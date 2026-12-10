import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { textProvider } from "@/lib/ai";
import type { DirectorShot, Edl } from "@/lib/crew/edl";
import type { ManualSource } from "@/lib/crew/edl-draft";
import { applyEdlOperations, changedEdlShots, type EdlEditOp, type ManualEdl } from "@/lib/crew/edl-edit";
import { loadManualImage } from "@/lib/crew/edl-images";
import { lessonsFor } from "@/lib/crew/lessons";
import { publishPolicy } from "@/lib/crew/publish-policy";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { CrewRecorder } from "./crew";
import { runQcAndRevise } from "./crew/revision";
import { duration, ffmpeg } from "./ffmpeg";
import { historyAudioArgs } from "./history-audio";
import { lifeMusicPlan } from "./life-score";
import { drawImage } from "./images";
import { makeLifeRerender } from "./life-revision";
import { fitForRelease } from "./release";
import {
  LIFE_INPUT_BODY,
  LIFE_INPUT_INTRO,
  LIFE_INPUT_MUSIC,
  LIFE_INPUT_SFX,
  LIFE_INPUT_VOICE,
  lifeEditImageName,
  lifeEditInputSchema,
} from "./manual-life-input";
import { restoreManualInput } from "./manual-source";
import { approvedTracksByMood, type AiTracksByMood } from "./music-tracks";
import { OwnerReturnSourceUnavailableError, prepareOwnerReturnEdl } from "./owner-return-edl";
import { LIFE_FRAMES, LIFE_SHOT_SECONDS, joinVideos } from "./render";

const CHANNEL = "chuyen-doi";
const FRAME_WIDTH = 1920;
const FRAME_HEIGHT = 1080;
const IMAGE_WIDTH = 1280;
const IMAGE_HEIGHT = 768;
const SUBTITLE_FONT_SIZE = 62;
const SUBTITLE_MARGIN = 70;
const LIFE_MUSIC_GAIN = 0.22;
const MAX_TIMELINE_DRIFT_SECONDS = 0.5;

type LifeChangesInput = { edl: Edl; shots: DirectorShot[]; seconds: number; ops: readonly EdlEditOp[] };

/** Separate material picture changes from explicitly edited audio tracks. */
export function lifeManualChanges({ edl, shots, seconds, ops }: LifeChangesInput) {
  const draft = applyEdlOperations({ channel: CHANNEL, edl, shots, seconds, ops });
  return {
    draft,
    changedIds: changedEdlShots({ before: { edl, imageReplacements: {} }, after: draft, shots }),
    musicChanged: ops.some(({ type }) => type === "setMusic"),
    effectsChanged: ops.some(({ type }) => type === "addSfx" || type === "moveSfx" || type === "removeSfx"),
  };
}

type ImageReplacementsInput = {
  videoId: number;
  source: ManualSource;
  draft: ManualEdl;
  prompts: { prompt: string }[];
  dir: string;
};

async function lifeImageFiles({ videoId, source, draft, prompts, dir }: ImageReplacementsInput): Promise<string[]> {
  const images = source.shots.map((_, index) => path.join(dir, lifeEditImageName(index)));
  const shotIndex = new Map(source.shots.map(({ id }, index) => [id, index]));
  for (const [shotId, replacement] of Object.entries(draft.imageReplacements)) {
    const index = shotIndex.get(shotId);
    if (index === undefined) throw new Error("Không tìm thấy cảnh cần đổi ảnh trong bản nguồn.");
    if (replacement.kind === "asset") {
      const file = path.join(dir, replacement.name);
      const bytes = await loadManualImage({ videoId, sourceAssetId: source.assetId, replacement });
      await writeFile(file, bytes);
      images[index] = file;
    } else {
      const file = path.join(dir, `replacement-${index}.jpg`);
      await drawImage(`${prompts[index].prompt}\nĐiều chỉnh hình: ${replacement.note}`, file, { width: IMAGE_WIDTH, height: IMAGE_HEIGHT, seed: index });
      images[index] = file;
    }
  }
  return images;
}

type LifeMixInput = {
  body: string;
  voice: string;
  seconds: number;
  out: string;
  sourceMusic?: string;
  sourceMusicGain?: number;
  generatedSfx?: string;
  edl: Edl;
  manualMusic: boolean;
  manualEffects: boolean;
  aiTracksByMood: AiTracksByMood;
};

async function applyLifeMix({ body, voice, seconds, out, sourceMusic, sourceMusicGain, generatedSfx, edl, manualMusic, manualEffects, aiTracksByMood }: LifeMixInput): Promise<string> {
  const recordedScore = sourceMusic ? [{ file: sourceMusic, start: 0, end: seconds, gain: sourceMusicGain ?? LIFE_MUSIC_GAIN }] : [];
  const music = manualMusic ? lifeMusicPlan(edl.music, seconds, aiTracksByMood) : recordedScore;
  await ffmpeg(historyAudioArgs({
    voice, video: body, shots: [], seconds, out, music, drums: [], shouts: [],
    generatedSfx: manualEffects ? undefined : generatedSfx,
    effects: manualEffects ? edl.sfx : undefined,
  }));
  return out;
}

type ManualLifeRenderInput = {
  videoId: number;
  title: string;
  dir: string;
  source: ManualSource;
  ops: EdlEditOp[];
  ownerNote?: string;
  currentAssets: Readonly<Record<string, number>>;
};

/** Reuse the saved body, intro and voice. Only build crossfade groups affected by an edited picture. */
export async function renderManualLife({ videoId, title, dir, source, ops, ownerNote, currentAssets }: ManualLifeRenderInput) {
  if (!source.bundle || source.channel !== CHANNEL) throw new Error("Video chưa có dữ liệu nguồn chuyện đời.");
  const manifest = await restoreManualInput({ videoId, assetId: source.assetId, dir, bundle: source.bundle, currentAssets })
    .then(async (file) => lifeEditInputSchema.parse(JSON.parse(await readFile(file, "utf8"))))
    .catch((error: unknown) => {
      if (!ownerNote) throw error;
      throw new OwnerReturnSourceUnavailableError("Không khôi phục được bản nguồn đã lưu.", { cause: error });
    });
  if (manifest.prompts.length !== source.shots.length || manifest.hasIntro !== (source.bodyOffset > 0)) {
    if (ownerNote) throw new OwnerReturnSourceUnavailableError("Dữ liệu nguồn chuyện đời không khớp timeline.");
    throw new Error("Dữ liệu nguồn chuyện đời không khớp timeline.");
  }

  const { draft, changedIds: manualChanges, musicChanged, effectsChanged } = lifeManualChanges({ ...source, ops });
  const voice = path.join(dir, LIFE_INPUT_VOICE);
  const intro = manifest.hasIntro ? path.join(dir, LIFE_INPUT_INTRO) : undefined;
  const music = manifest.hasBaseMusic ? path.join(dir, LIFE_INPUT_MUSIC) : undefined;
  const generatedSfx = manifest.hasGeneratedSfx ? path.join(dir, LIFE_INPUT_SFX) : undefined;
  const images = await lifeImageFiles({ videoId, source, draft, prompts: manifest.prompts, dir });
  const image = (index: number) => images[index];
  const narration = { audio: voice, cues: source.cues, seconds: source.seconds };
  let body = path.join(dir, LIFE_INPUT_BODY);
  const [sourceBodySeconds, sourceIntroSeconds] = await Promise.all([duration(body), intro ? duration(intro) : 0]);
  if (Math.abs(sourceIntroSeconds - source.bodyOffset) > MAX_TIMELINE_DRIFT_SECONDS) {
    if (ownerNote) throw new OwnerReturnSourceUnavailableError("Độ dài mở đầu không khớp với bản nguồn đã lưu.");
    throw new Error("Độ dài mở đầu không khớp với bản nguồn đã lưu.");
  }

  const ownerPatch = ownerNote ? await prepareOwnerReturnEdl({ source, note: ownerNote }) : null;
  const { edl, changedIds } = ownerPatch ?? { edl: draft.edl, changedIds: manualChanges };

  if (changedIds.length) {
    const lifeRerender = makeLifeRerender({
      dir, name: "manual-life", file: body, narration, scenes: source.shots,
      actions: manifest.prompts.map(({ action }) => action), w: FRAME_WIDTH, h: FRAME_HEIGHT,
      fontSize: SUBTITLE_FONT_SIZE, marginV: SUBTITLE_MARGIN, shotSeconds: LIFE_SHOT_SECONDS, frames: LIFE_FRAMES,
      imgOf: image,
    });
    try {
      body = await lifeRerender.rerender(changedIds, edl);
    } finally {
      await lifeRerender.dispose();
    }
  }

  const manualMusic = manifest.manualMusic || musicChanged;
  const manualEffects = manifest.manualEffects || effectsChanged;
  // Nhạc theo EDL phải dùng bài AI đã duyệt như bản dựng đầu; chỉ tải khi thật sự dựng lại nhạc.
  const aiTracksByMood = manualMusic ? await approvedTracksByMood(CHANNEL) : {};
  if (musicChanged || effectsChanged) {
    body = await applyLifeMix({
      body, voice, seconds: source.seconds, out: path.join(dir, "manual-body-mix.mp4"), sourceMusic: music, sourceMusicGain: manifest.baseMusicGain,
      generatedSfx, edl, manualMusic, manualEffects, aiTracksByMood,
    });
  }

  if (Math.abs(await duration(body) - sourceBodySeconds) > MAX_TIMELINE_DRIFT_SECONDS) {
    throw new Error("Bản chỉnh làm lệch thời lượng thân video.");
  }

  let file = body;
  if (intro) {
    file = path.join(dir, "manual-life-export.mp4");
    await joinVideos([intro, body], file);
    if (Math.abs(await duration(file) - (sourceBodySeconds + sourceIntroSeconds)) > MAX_TIMELINE_DRIFT_SECONDS) {
      throw new Error("Bản chỉnh làm lệch thời lượng bản xuất.");
    }
  }

  const [lessons, policy, thresholds] = await Promise.all([
    lessonsFor({ role: "film-editor", channel: CHANNEL }), publishPolicy(CHANNEL), loadQcThresholds(),
  ]);
  const revision = await runQcAndRevise({
    videoId, channel: CHANNEL, file: await fitForRelease(file, source.seconds + source.bodyOffset), shots: source.shots, edl, cues: source.cues,
    seconds: source.seconds + source.bodyOffset,
    coldOpen: intro ? { seconds: source.bodyOffset, shotIds: [] } : undefined,
    manualReview: "whole",
    mediaFilesOf: (shotId) => [images[Number(shotId.slice(1))] ?? ""],
    audioFiles: [voice, ...(music ? [music] : [])],
    context: ownerNote ? `Rà soát bản sửa tự động của "${title}" theo ghi chú chủ kênh: ${ownerNote}` : `Bản chỉnh tay của video chuyện đời: ${title}.`,
    lessons, policy, thresholds, provider: textProvider(), recorder: new CrewRecorder(),
    rerender: async () => { throw new Error("QC thủ công không tự đổi bản dựng."); },
  });

  return {
    kind: "chuyen-doi" as const, revision, edl, changedCount: changedIds.length, aiTracksByMood,
    snapshot: { manifest: { ...manifest, manualMusic, manualEffects }, body, voice, image, intro, music, generatedSfx },
  };
}
