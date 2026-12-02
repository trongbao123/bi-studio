import path from "node:path";
import { z } from "zod";
import type { ManualSource } from "@/lib/crew/edl-draft";
import { edlSchema, type Edl } from "@/lib/crew/edl";
import type { GeoPoint } from "@/lib/story/geocode";
import { storyboardSchema, type Shot } from "@/lib/story/storyboard";
import { archiveManualInput } from "./manual-source";
import type { NarrationWithEngine } from "./history-render";

const historyShotSchema = storyboardSchema.shape.scenes.element.extend({
  start: z.number(), end: z.number(), narration: z.string().optional(),
});

export const historyEditInputSchema = z.object({
  version: z.literal(1),
  kind: z.literal("lich-su"),
  shots: z.array(historyShotSchema),
  places: z.array(z.tuple([z.string(), z.object({ lat: z.number(), lon: z.number() })])),
  baseline: edlSchema,
  engine: z.string(),
});

/** Cùng tên clip trong lúc chụp nguồn và khi bung archive ở runner khác. */
export const historyEditSceneName = (index: number) => `picture-${index}.mp4`;
export const historyEditVoiceName = "voice.wav";

type SnapshotHistoryInput = {
  videoId: number;
  releaseId: number;
  source: ManualSource;
  shots: Shot[];
  sceneFiles: string[];
  places: Map<string, GeoPoint>;
  baseline: Edl;
  narration: NarrationWithEngine;
};

/** Lưu clip chưa ghép và giọng tách riêng để vòng chỉnh tay dùng lại các cảnh giữ nguyên. */
export async function snapshotHistoryInput({ videoId, releaseId, source, shots, sceneFiles, places, baseline, narration }: SnapshotHistoryInput) {
  if (shots.length !== sceneFiles.length || shots.length !== source.shots.length) throw new Error("Thiếu clip nguồn cho các cảnh trong timeline.");
  const files = Object.fromEntries(sceneFiles.map((file, index) => [historyEditSceneName(index), path.resolve(file)]));
  files[historyEditVoiceName] = path.resolve(narration.audio);
  const manifest = historyEditInputSchema.parse({
    version: 1, kind: "lich-su", shots, places: [...places], baseline, engine: narration.engine,
  });
  return archiveManualInput({ videoId, releaseId, assetId: source.assetId, files, manifest });
}
