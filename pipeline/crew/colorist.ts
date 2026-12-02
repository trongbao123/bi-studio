import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { GEMINI_QUALITY } from "@/lib/ai";
import { extractJson } from "@/lib/ai/cli";
import type { Route } from "@/lib/ai/routing";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { CHANNEL_STYLE, type ChannelId } from "@/lib/crew/channel-style";
import type { Edl } from "@/lib/crew/edl";
import { ffmpegBytes, pool } from "../ffmpeg";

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
const COLORIST_TIMEOUT_MS = 60_000;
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

/** Review small frames in bounded batches, preserving existing grades when a route cannot respond. */
export async function runColorist({ frames, edl, channel, routes }: ColoristInput): Promise<Edl> {
  const apiKey = process.env.GEMINI_API_KEY;
  const imageRoutes = routes.filter((route) => route.provider === "gemini");
  if (!apiKey || !imageRoutes.length || !frames.length) return edl;
  const { classifyGeminiApiError } = await import("@/lib/ai/gemini-video");
  const client = new GoogleGenAI({ apiKey });
  const gradeByShot = new Map(edl.shots.map((shot) => [shot.shotId, shot.grade]));
  let graded = edl;
  for (let offset = 0; offset < frames.length; offset += FRAME_BATCH_SIZE) {
    const batch = frames.slice(offset, offset + FRAME_BATCH_SIZE);
    const previews = await pool(batch, FRAME_PREP_CONCURRENCY, async ({ shotId, jpg }) => {
      const data = await ffmpegBytes(["-i", jpg, "-vf", `scale=${FRAME_WIDTH}:-2`, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1"]).catch(() => null);
      return data ? { shotId, data: data.toString("base64") } : null;
    });
    const available = previews.filter((preview) => preview !== null);
    if (!available.length) continue;
    for (const route of imageRoutes) {
      try {
        const gradingResponse = await client.models.generateContent({
          model: route.model || GEMINI_QUALITY[0],
          contents: [{ role: "user", parts: [
            { text: `Colorist kênh ${channel}. Chỉ đề xuất đổi tông cho cảnh lệch tông. Preset: ${CHANNEL_STYLE[channel].grades.join(", ")}. Trả JSON {"suggestions":[{"shotId":"…","grade":"…"}]}.` },
            ...available.flatMap(({ shotId, data }) => [
              { text: `${shotId}, tông hiện tại: ${gradeByShot.get(shotId)}` },
              { inlineData: { data, mimeType: "image/jpeg" } },
            ]),
          ] }],
          config: { responseMimeType: "application/json", abortSignal: AbortSignal.timeout(COLORIST_TIMEOUT_MS) },
        });
        const { suggestions } = suggestionsSchema.parse(extractJson(gradingResponse.text ?? ""));
        graded = applyColoristGrades({ edl: graded, channel, sampledShotIds: new Set(available.map(({ shotId }) => shotId)), suggestions });
        break;
      } catch (error) {
        const cause = classifyGeminiApiError(error);
        console.warn(`⚠ Colorist: ${cause.message}`);
        if (cause instanceof QuotaExhaustedError) return graded;
      }
    }
  }
  return graded;
}
