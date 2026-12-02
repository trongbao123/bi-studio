import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { crewJobs, videos, type VideoMeta, type VideoQc } from "@/db/schema";
import { draftSchema, loadManualEditorVideo, saveManualSource } from "@/lib/crew/edl-draft";
import { loadSecrets } from "@/lib/secrets";
import { capOutput, runUrl } from "./crew";
import { qcDecisionStatus, qcKeptProblems } from "./crew/qc-outcome";
import { buildHistoryVideo } from "./history-script";
import { dedupeArtImages } from "./history-meta";
import { musicPlanFromEdl } from "./history-transitions";
import { duration } from "./ffmpeg";
import { snapshotHistoryInput } from "./manual-history-input";
import { renderManualHistory } from "./manual-history-render";
import { ensureRelease, fitForRelease, uploadAsset } from "./release";

type ManualQueuedRender = { videoId: number; jobId: number };

async function claimManualRender({ videoId, jobId }: ManualQueuedRender) {
  return db().transaction(async (tx) => {
    const [video] = await tx.select().from(videos).where(eq(videos.id, videoId)).for("update");
    const [job] = await tx.select().from(crewJobs)
      .where(and(eq(crewJobs.videoId, videoId), eq(crewJobs.id, jobId))).for("update");
    if (!video || job?.role !== "film-editor" || job.model !== "người" || job.status !== "queued") return null;
    const { status, assets } = video;
    const draft = draftSchema.parse(job.output);
    if (assets["long.mp4"] !== draft.sourceAssetId || status === "rendering" || video.uploadStatus === "uploading" || video.youtubeVideoId) {
      throw new Error("Bản nguồn đã đổi, đang dựng/đăng, hoặc đã có trên YouTube.");
    }
    await tx.update(videos).set({ status: "rendering", runUrl: runUrl(), updatedAt: new Date() }).where(eq(videos.id, videoId));
    await tx.update(crewJobs).set({ status: "running", startedAt: new Date(), runUrl: runUrl() }).where(eq(crewJobs.id, jobId));
    return { assets, meta: video.meta, status, draft, sourceAssetId: draft.sourceAssetId };
  });
}

async function failManualJob({ videoId, jobId }: ManualQueuedRender, error: unknown) {
  const summary = error instanceof Error ? error.message : String(error);
  await db().update(crewJobs).set({ status: "failed", finishedAt: new Date(), summary: summary.slice(0, 300) })
    .where(and(eq(crewJobs.id, jobId), eq(crewJobs.videoId, videoId)));
}

/** Dựng bản chỉnh tay của đúng job đã lưu, giữ nguyên bản xuất nếu xử lý hỏng trước khi đẩy lên kho. */
export async function runManualEdlRender({ videoId, jobId }: ManualQueuedRender): Promise<void> {
  if (!Number.isSafeInteger(videoId) || !Number.isSafeInteger(jobId) || videoId < 1 || jobId < 1) {
    throw new Error("Lệnh dựng tay cần mã video và mã lượt hợp lệ.");
  }
  await loadSecrets(true);
  const saved = await claimManualRender({ videoId, jobId }).catch(async (error: unknown) => {
    await failManualJob({ videoId, jobId }, error);
    throw error;
  });
  if (!saved) return;
  const dir = await mkdtemp(path.join(tmpdir(), "manual-edit-"));
  try {
    const editor = await loadManualEditorVideo(videoId);
    const source = editor?.source;
    if (!editor || !source?.bundle || source.assetId !== saved.sourceAssetId || source.channel !== "lich-su") {
      throw new Error("Không còn clip nguồn đúng với bản đã chỉnh.");
    }
    const rendered = await renderManualHistory({
      videoId, title: editor.title, dir, source, ops: saved.draft.ops, currentAssets: saved.assets,
    });
    const releaseId = await ensureRelease(videoId, false);
    if (!releaseId) throw new Error("Không mở được release của video.");
    const seconds = await duration(rendered.revision.file);
    const assetId = await uploadAsset(videoId, releaseId, await fitForRelease(rendered.revision.file, seconds), `edit-export-${jobId}.mp4`);
    if (!assetId) throw new Error("Không cất được bản xuất chỉnh tay.");
    const newSource = { ...source, assetId, edl: rendered.edl, bundle: undefined };
    const bundle = await snapshotHistoryInput({
      videoId, releaseId, source: newSource, shots: rendered.shots, places: rendered.places,
      baseline: rendered.baseline, sceneFiles: rendered.sceneFiles, narration: rendered.narration,
    }).catch((error: unknown) => {
      console.warn("Không lưu được clip nguồn cho lượt chỉnh tiếp:", error);
      return undefined;
    });
    const { revision } = rendered;
    const problems = qcKeptProblems(revision);
    const status = qcDecisionStatus(revision.decision);
    const finishHistory = status !== "held";
    const qc: VideoQc = {
      score: revision.score, decision: revision.decision, byCriterion: revision.byCriterion,
      aiCoverage: revision.aiCoverage, rounds: revision.rounds, issues: revision.issues,
    };
    const historyCredits: NonNullable<VideoMeta["historyCredits"]> = {
      images: dedupeArtImages([
        ...(saved.meta?.historyCredits?.images ?? []).map((image) => ({ ...image, file: "" })), ...rendered.images,
      ]).map(({ title, url, license, artist, synthetic }) => ({ title, url, license, artist, synthetic })),
      musicFiles: [...new Set(musicPlanFromEdl(rendered.edl, source.seconds).map(({ file }) => file))],
    };
    const finishMeta = { historyCredits, historyFinishPending: finishHistory };
    await db().update(videos).set({
      status: finishHistory ? "rendering" : status, qc, durationSec: Math.round(seconds),
      uploadStatus: "none", uploadError: null,
      meta: sql`coalesce(${videos.meta}, '{}'::jsonb) || ${JSON.stringify(finishMeta)}::jsonb`,
      assets: sql`${videos.assets} || jsonb_build_object('long.mp4', ${assetId}::bigint)`,
      error: problems.length ? problems.join("\n").slice(0, 2000) : null, updatedAt: new Date(),
    }).where(eq(videos.id, videoId));
    await saveManualSource(videoId, { ...newSource, bundle }).catch((error: unknown) => console.warn(error));
    await db().update(crewJobs).set({
      status: "done", finishedAt: new Date(), summary: `Bản chỉnh tay: dựng lại ${rendered.changedCount} cảnh`,
      output: capOutput(rendered.edl),
    }).where(eq(crewJobs.id, jobId));
    if (finishHistory) {
      await buildHistoryVideo(videoId).catch((error: unknown) => {
        console.warn("Bản chỉnh tay đã lưu, bước ghi công sẽ thử lại:", error);
      });
    }
  } catch (error) {
    await failManualJob({ videoId, jobId }, error);
    const [current] = await db().select({ assets: videos.assets }).from(videos).where(eq(videos.id, videoId));
    await db().update(videos).set({
      status: current?.assets["long.mp4"] === saved.sourceAssetId ? saved.status : "failed",
      updatedAt: new Date(),
    }).where(and(eq(videos.id, videoId), eq(videos.status, "rendering")));
    throw error;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
