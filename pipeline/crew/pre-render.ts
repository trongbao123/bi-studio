import path from "node:path";
import { and, eq, gte, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { crewJobs } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { geminiCliConfigured } from "@/lib/ai/cli";
import type { ChannelId } from "@/lib/crew/channel-style";
import { shotIdOf, type DirectorShot, type Edl } from "@/lib/crew/edl";
import { lessonsFor } from "@/lib/crew/lessons";
import { loadJobOverrides, resolveJobChain } from "@/lib/ai/job-routing";
import { loadCrewOverrides, roleEnabled } from "@/lib/crew/overrides";
import type { Shot } from "@/lib/story/storyboard";
import type { CrewJobCtx, CrewRecorder } from "../crew";
import { ffmpeg, pool } from "../ffmpeg";
import { renderAnimatedArtScene, type ArtImage } from "../scene-art";
import { gradeFilter, styleOverridesFor } from "../scene-grade";
import type { SceneRenderers } from "../history-scene";
import type { Cue } from "../text";
import { runColorist, type CrewFrame } from "./colorist";
import { patchEdl } from "./film-editor";
import { retentionIssues, runRetentionEditor } from "./retention-editor";
import { runVideoArtist } from "./video-artist";

type CrewRenderContext = { channel: ChannelId; recorder: CrewRecorder; ctx: CrewJobCtx };
type RetentionPassInput = CrewRenderContext & {
  edl: Edl;
  script: string;
  shots: DirectorShot[];
  cues: Cue[];
  seconds: number;
};
type CrewMediaInput = CrewRenderContext & {
  edl: Edl;
  frames: CrewFrame[];
  artistFrames: CrewFrame[];
  dir: string;
  videoId: number;
};
export type CrewMediaResult = { edl: Edl; clips: Map<string, string> };

/** Gemini goes to today's QC before pre-render roles can use it. */
async function qcUsedGeminiToday(): Promise<boolean> {
  if (!process.env.DB_URL && !process.env.DATABASE_URL) return false;
  const utcDayStart = new Date();
  utcDayStart.setUTCHours(0, 0, 0, 0);
  const [row] = await db().select({ id: crewJobs.id }).from(crewJobs).where(and(
    eq(crewJobs.role, "qc"), eq(crewJobs.status, "done"), isNotNull(crewJobs.score), gte(crewJobs.startedAt, utcDayStart),
  )).limit(1).catch(() => []);
  return Boolean(row);
}

/** Apply one editor patch from retention risks backed by the channel lesson book. */
export async function refineEdlForRetention({ edl, script, shots, cues, seconds, channel, recorder, ctx }: RetentionPassInput): Promise<Edl> {
  const job = await recorder.start("retention", ctx);
  try {
    const lessons = await lessonsFor({ role: "retention", channel });
    if (!lessons) {
      await job.skip("Chưa có bài học giữ chân từ số liệu");
      return edl;
    }
    const [jobOverrides, canUseGemini] = await Promise.all([loadJobOverrides(), qcUsedGeminiToday()]);
    const routes = resolveJobChain("retention", jobOverrides).routes.filter(({ provider }) => {
      return provider !== "gemini-cli" || canUseGemini;
    });
    if (!routes.length) {
      await job.skip("Chưa có route giữ chân dùng được trước QC");
      return edl;
    }
    const { risks } = await runRetentionEditor({ edl, script, lessons });
    const issues = retentionIssues({ shots, risks });
    if (!issues.length) {
      await job.done({ summary: "Không phát hiện cảnh cần sửa nhịp", output: { risks: issues } });
      return edl;
    }
    const patched = await patchEdl({ edl, issues, shots, cues, channel, seconds, lessons, provider: textProvider() });
    if (patched.failed) throw new Error(`Film Editor chưa sửa đủ các cảnh: ${issues.flatMap((issue) => issue.shotIds ?? []).join(", ")}`);
    await job.done({ summary: `Đã áp dụng bản sửa cho ${issues.length} vấn đề về nhịp dựng`, output: { risks: issues } });
    return patched.edl;
  } catch (error) {
    await job.fail(error);
    throw error;
  }
}

/** Decide if a media role can run before drawing the stills in advance. */
export async function shouldPrepareCrewMedia(edl: Edl): Promise<boolean> {
  if (geminiCliConfigured() && await qcUsedGeminiToday()) return true;
  if (!edl.shots.some(({ emphasis }) => emphasis.includes("hero_clip"))) return false;
  const overrides = await loadCrewOverrides();
  return (overrides["video-artist"]?.limit ?? 0) > 0 && roleEnabled("video-artist", overrides);
}

/** Return approved shot grades and available motion clips, preserving the render on role failure. */
export async function prepareCrewMedia({ edl, frames, artistFrames, dir, videoId, channel, recorder, ctx }: CrewMediaInput): Promise<CrewMediaResult> {
  const overrides = await loadCrewOverrides();
  let graded = edl;
  if (geminiCliConfigured() && await qcUsedGeminiToday()) {
    const colorist = await recorder.start("colorist", ctx);
    try {
      graded = await runColorist({ edl, frames, channel, routes: resolveJobChain("colorist", await loadJobOverrides()).routes });
      const changed = graded.shots.filter((shot, index) => shot.grade !== edl.shots[index]?.grade).length;
      await colorist.done({ summary: `Đổi tông ${changed} cảnh`, output: graded });
    } catch (error) {
      await colorist.fail(error);
    }
  }

  const limit = overrides["video-artist"]?.limit ?? 0;
  const noClips: CrewMediaResult = { edl: graded, clips: new Map() };
  if (limit <= 0 || !roleEnabled("video-artist", overrides)) return noClips;
  if (!graded.shots.some(({ emphasis }) => emphasis.includes("hero_clip"))) return noClips;
  const artist = await recorder.start("video-artist", ctx);
  try {
    const clips = await runVideoArtist({ edl: graded, limit, frames: artistFrames, videoId, dir });
    if (!clips.size) {
      await artist.skip("Kaggle không trả clip, giữ ảnh tĩnh");
      return noClips;
    }
    await artist.done({ summary: `Dựng ${clips.size} clip từ ảnh`, model: "LTX-Video", output: { shotIds: [...clips.keys()] } });
    return { edl: graded, clips };
  } catch (error) {
    await artist.fail(error);
    return noClips;
  }
}

/** Đầu vào `applyCrewMedia` — `sceneParallel` do bên gọi truyền (hằng số đọc env của `history-render.ts`, tránh import ngược). */
export type CrewMediaApplyInput = { shots: Shot[]; renderers: SceneRenderers; edl: Edl; baseline: Edl; sceneParallel: number } & {
  sceneFiles: string[];
  artByScene: (ArtImage | undefined)[];
  graded: Edl;
  clips: Map<string, string>;
};

/**
 * Áp EDL đã chấm (Film Editor/Colorist/clip động) vào từng cảnh: có clip động (Video Artist) thì dựng ảnh động
 * trước, không thì đổi tông màu nếu Colorist THỰC SỰ đổi khác EDL cũ — tách khỏi `history-render.ts` (vượt
 * ngưỡng 400 dòng khi thêm `transientFailure`/vân tay cảnh, C1/C2 review) vì đây là MỘT bước rõ: "áp kết quả
 * crew đã có vào cảnh đã dựng", không cần gì khác từ `buildHistoryVideo`.
 */
export async function applyCrewMedia({ shots, renderers, sceneFiles, artByScene, edl, graded, clips, baseline, sceneParallel }: CrewMediaApplyInput) {
  const motion = new Map<string, string>();
  const originalStyles = styleOverridesFor(edl, baseline, shots);
  const styles = styleOverridesFor(graded, baseline, shots);
  const oldGrades = new Map(edl.shots.map((shot) => [shot.shotId, shot.grade]));
  const gradeById = new Map(graded.shots.map((shot) => [shot.shotId, shot.grade]));
  const rejectedGrades = new Set<string>();
  const nextFiles = await pool(shots, sceneParallel, async (shot, index) => {
    const shotId = shotIdOf(index);
    const clip = clips.get(shotId);
    const art = artByScene[index];
    const sceneDir = path.dirname(sceneFiles[index]);
    const changedGrade = oldGrades.get(shotId) !== gradeById.get(shotId);
    const out = path.join(sceneDir, "crew-scene.mp4");
    if (clip && art) {
      try {
        await renderAnimatedArtScene({ shot, art, clip, out, grade: gradeById.get(shotId) });
        motion.set(shotId, clip);
        return out;
      } catch (error) {
        console.warn(`⚠ Giữ ảnh tĩnh cho ${shotId}: ${String(error)}`);
      }
    }
    if (!changedGrade) return sceneFiles[index];
    try {
      if (art) {
        await renderers.art({ shot, art, out, ...styles[index] });
      } else {
        const grade = gradeById.get(shotId);
        const appliedGrade = originalStyles[index].grade;
        // The encoded scene cannot replace an existing grade without its original render inputs.
        if (appliedGrade && appliedGrade !== "neutral") {
          rejectedGrades.add(shotId);
          return sceneFiles[index];
        }
        if (!grade || grade === "neutral") return sceneFiles[index];
        await ffmpeg(["-i", sceneFiles[index], "-vf", gradeFilter(grade), "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out]);
      }
      return out;
    } catch (error) {
      rejectedGrades.add(shotId);
      console.warn(`⚠ Giữ tông cũ cho ${shotId}: ${String(error)}`);
      return sceneFiles[index];
    }
  });
  nextFiles.forEach((file, index) => { sceneFiles[index] = file; });
  if (!rejectedGrades.size) return { edl: graded, motion };
  return { motion, edl: { ...graded, shots: graded.shots.map((shot) => {
    const previous = oldGrades.get(shot.shotId);
    return rejectedGrades.has(shot.shotId) && previous ? { ...shot, grade: previous } : shot;
  }) } };
}
