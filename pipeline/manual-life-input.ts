import path from "node:path";
import { z } from "zod";
import type { ManualSource } from "@/lib/crew/edl-draft";
import { archiveManualInput } from "./manual-source";

export const lifeEditInputSchema = z.object({
  version: z.literal(1),
  kind: z.literal("chuyen-doi"),
  prompts: z.array(z.object({ prompt: z.string(), action: z.boolean(), hero: z.boolean().optional() })),
  hasIntro: z.boolean(),
  hasBaseMusic: z.boolean(),
  baseMusicGain: z.number().min(0).max(1).optional(),
  hasGeneratedSfx: z.boolean(),
  manualMusic: z.boolean(),
  manualEffects: z.boolean(),
});

export type ManualLifeInput = z.infer<typeof lifeEditInputSchema>;
export const LIFE_INPUT_BODY = "body.mp4";
export const LIFE_INPUT_VOICE = "voice.wav";
export const LIFE_INPUT_INTRO = "intro.mp4";
export const LIFE_INPUT_MUSIC = "music.m4a";
export const LIFE_INPUT_SFX = "effects.wav";

/** Tên ảnh theo chỉ số cảnh trong manifest. */
export const lifeEditImageName = (index: number) => `picture-${index}.jpg`;

type SnapshotLifeInput = {
  videoId: number;
  releaseId: number;
  source: ManualSource;
  manifest: ManualLifeInput;
  body: string;
  voice: string;
  image: (index: number) => string;
  intro?: string;
  music?: string | null;
  generatedSfx?: string;
};

/** Ảnh, thân và các lớp âm thanh được giữ thành đầu vào riêng để đổi cảnh hoặc phối lại độc lập. */
export async function snapshotLifeInput({ videoId, releaseId, source, manifest, body, voice, image, intro, music, generatedSfx }: SnapshotLifeInput) {
  if (manifest.prompts.length !== source.shots.length) throw new Error("Số ảnh nguồn không khớp timeline chuyện đời.");
  const files = Object.fromEntries(manifest.prompts.map((_, index) => [lifeEditImageName(index), path.resolve(image(index))]));
  files[LIFE_INPUT_BODY] = path.resolve(body);
  files[LIFE_INPUT_VOICE] = path.resolve(voice);
  if (intro) files[LIFE_INPUT_INTRO] = path.resolve(intro);
  if (music) files[LIFE_INPUT_MUSIC] = path.resolve(music);
  if (generatedSfx) files[LIFE_INPUT_SFX] = path.resolve(generatedSfx);
  return archiveManualInput({ videoId, releaseId, assetId: source.assetId, files, manifest: lifeEditInputSchema.parse(manifest) });
}
