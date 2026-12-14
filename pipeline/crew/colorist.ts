import { recordProviderCall } from "@/lib/ai/provider-call-usage";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { CliProvider, geminiCliConfigured } from "@/lib/ai/cli";
import type { Route } from "@/lib/ai/routing";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { CHANNEL_STYLE, type ChannelId } from "@/lib/crew/channel-style";
import type { Edl } from "@/lib/crew/edl";
import { ffmpeg, pool } from "../ffmpeg";

export type CrewFrame = { shotId: string; jpg: string };
type ColorSuggestion = { shotId: string; grade: string };
type ColoristGradesInput = {
  edl: Edl;
  channel: ChannelId;
  sampledShotIds: ReadonlySet<string>;
  suggestions: readonly ColorSuggestion[];
};

const FRAME_WIDTH = 320;
const FRAME_BATCH_SIZE = 40;
const FRAME_PREP_CONCURRENCY = 4;
const suggestionsSchema = z.object({ suggestions: z.array(z.object({ shotId: z.string(), grade: z.string() })) });

/** Apply only channel-approved presets to shots visible in the current request. */
export function applyColoristGrades({ edl, channel, sampledShotIds, suggestions }: ColoristGradesInput): Edl {
  const allowedGrades = CHANNEL_STYLE[channel].grades;
  const gradeByShot = new Map<string, (typeof allowedGrades)[number]>();
  for (const { shotId, grade } of suggestions) {
    if (!sampledShotIds.has(shotId)) continue;
    const allowedGrade = allowedGrades.find((preset) => preset === grade);
    if (allowedGrade) gradeByShot.set(shotId, allowedGrade);
  }
  if (!gradeByShot.size) return edl;
  return {
    ...edl,
    shots: edl.shots.map((shot) => {
      const grade = gradeByShot.get(shot.shotId);
      return grade && grade !== shot.grade ? { ...shot, grade } : shot;
    }),
  };
}

type ColoristInput = { frames: CrewFrame[]; edl: Edl; channel: ChannelId; routes: Route[] };

/** Review frames in bounded batches with Gemini CLI OAuth, preserving existing grades on failure. */
export async function runColorist({ frames, edl, channel, routes }: ColoristInput): Promise<Edl> {
  const credentials = process.env.GEMINI_OAUTH_CREDS ?? "";
  const imageRoutes = routes.filter((route) => route.provider === "gemini-cli");
  if (!geminiCliConfigured() || !imageRoutes.length || !frames.length) return edl;

  const work = await mkdtemp(path.join(os.tmpdir(), "crew-colorist-"));
  const gradeByShot = new Map(edl.shots.map((shot) => [shot.shotId, shot.grade]));
  let graded = edl;
  try {
    for (let offset = 0; offset < frames.length; offset += FRAME_BATCH_SIZE) {
      const batch = frames.slice(offset, offset + FRAME_BATCH_SIZE);
      const previews = await pool(batch, FRAME_PREP_CONCURRENCY, async ({ shotId, jpg }, index) => {
        const file = path.join(work, `frame-${index}.jpg`);
        const prepared = await ffmpeg(["-i", jpg, "-vf", `scale=${FRAME_WIDTH}:-2`, "-frames:v", "1", file]).then(() => true, () => false);
        return prepared ? { shotId, file } : null;
      });
      const available = previews.filter((preview) => preview !== null);
      if (!available.length) continue;
      const shotIndex = available.map(({ shotId }, index) => `media-${index}.jpg: ${shotId} (${gradeByShot.get(shotId)})`);
      for (const route of imageRoutes) {
        try {
          const system = `Bạn là Colorist kênh ${channel}. Chỉ đề xuất đổi tông cho ảnh lệch phong cách. Preset: ${CHANNEL_STYLE[channel].grades.join(", ")}.`;
          const prompt = `Đối chiếu mỗi ảnh với đúng shotId trong danh sách sau. Phải đọc ảnh trước khi đề xuất, trả danh sách rỗng nếu không có ảnh đọc được.\n${shotIndex.join("\n")}`;
          const imageFiles = available.map(({ file }) => file);
          const provider = new CliProvider("gemini", credentials, route.model);
          const usageRoute = { job: "colorist", provider: route.provider, model: route.model } as const;
          const { suggestions } = await recordProviderCall(usageRoute, () => provider.generateJson({ system, prompt, schema: suggestionsSchema, tier: "quality" }, imageFiles));
          graded = applyColoristGrades({ edl: graded, channel, sampledShotIds: new Set(available.map(({ shotId }) => shotId)), suggestions });
          break;
        } catch (error) {
          console.warn("⚠ Colorist:", error instanceof Error ? error.message : error);
          if (error instanceof QuotaExhaustedError) return graded;
        }
      }
    }
    return graded;
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => undefined);
  }
}
