import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { textProvider } from "@/lib/ai";
import type { ManualSource } from "@/lib/crew/edl-draft";
import { lessonsFor } from "@/lib/crew/lessons";
import { publishPolicy } from "@/lib/crew/publish-policy";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { loadManualImage } from "@/lib/crew/edl-images";
import { applyEdlOperations, changedEdlShots, type EdlEditOp } from "@/lib/crew/edl-edit";
import { CrewRecorder, runUrl } from "./crew";
import { runQcAndRevise } from "./crew/revision";
import { realRenderers } from "./history-render";
import { makeHistoryRedraw, makeHistoryRerender } from "./history-revision";
import { historyEditInputSchema, historyEditSceneName, historyEditVoiceName } from "./manual-history-input";
import { restoreManualInput } from "./manual-source";
import { OwnerReturnSourceUnavailableError, prepareOwnerReturnEdl } from "./owner-return-edl";
import type { ArtImage } from "./scene-art";

type ReviewScopeInput = { source: ManualSource; ops: EdlEditOp[]; changedIds: string[] };

/** Chỉ lấy cửa sổ gần cảnh đổi khi các track hậu kỳ giữ nguyên. */
export function manualReviewScope({ source, ops, changedIds }: ReviewScopeInput) {
  const visualOnly = ops.every(({ type }) => ["setTransition", "setCamera", "setGrade", "replaceImage"].includes(type));
  if (!visualOnly || !changedIds.length) return "whole" as const;
  const changed = new Set(changedIds);
  if (source.edl.coldOpen.shotIds.some((id) => changed.has(id))) return "whole" as const;
  const shots = source.shots.filter(({ id }) => changed.has(id));
  return {
    from: Math.min(...shots.map(({ start }) => start)) + source.bodyOffset,
    to: Math.max(...shots.map(({ end }) => end)) + source.bodyOffset,
  };
}

type ManualHistoryRenderInput = {
  videoId: number;
  title: string;
  dir: string;
  source: ManualSource;
  ops: EdlEditOp[];
  ownerNote?: string;
  currentAssets: Readonly<Record<string, number>>;
};

/** Dùng clip và giọng gốc, chỉ dựng lại các cảnh đã đổi hình. */
export async function renderManualHistory({ videoId, title, dir, source, ops, ownerNote, currentAssets }: ManualHistoryRenderInput) {
  if (!source.bundle) throw new Error("Video chưa có clip nguồn cho Xưởng xuất video.");
  const manifest = await restoreManualInput({ videoId, assetId: source.assetId, dir, bundle: source.bundle, currentAssets })
    .then(async (file) => historyEditInputSchema.parse(JSON.parse(await readFile(file, "utf8"))))
    .catch((error: unknown) => {
      if (!ownerNote) throw error;
      throw new OwnerReturnSourceUnavailableError("Không khôi phục được bản nguồn đã lưu.", { cause: error });
    });
  if (manifest.shots.length !== source.shots.length) {
    if (ownerNote) throw new OwnerReturnSourceUnavailableError("Timeline không khớp bản nguồn.");
    throw new Error("Timeline không khớp bản nguồn.");
  }
  const draft = applyEdlOperations({ ...source, ops });
  const ownerPatch = ownerNote ? await prepareOwnerReturnEdl({ source, note: ownerNote }) : null;
  const edl = ownerPatch?.edl ?? draft.edl;
  const changedIds = ownerPatch?.changedIds ?? changedEdlShots({
    before: { edl: source.edl, imageReplacements: {} }, after: draft, shots: source.shots,
  });
  const recorder = new CrewRecorder();
  const ctx = { videoId, runUrl: runUrl() };
  const log = (message: string) => console.log(message);
  const renderer = manifest.renderer ?? { era: title, side: "the armies in the story", setting: title, topicTerms: [title] };
  const renderers = realRenderers({ videoId, ...renderer, dir, log }, recorder, ctx);
  const sourceMedia = {
    art: new Map<string, ArtImage>(manifest.sceneArt.map(([shotId, image]) => [shotId, { ...image, file: path.join(dir, image.file) }])),
    motion: new Map(manifest.motion.map(([shotId, file]) => [shotId, path.join(dir, file)])),
  };
  const redrawnArt = new Map<string, ArtImage>();
  const images: ArtImage[] = [];
  const sceneFiles = source.shots.map((_, index) => path.join(dir, historyEditSceneName(index)));
  const narration = { audio: path.join(dir, historyEditVoiceName), engine: manifest.engine, cues: source.cues, seconds: source.seconds };
  const places = new Map(manifest.places);
  await Promise.all(source.shots.map((_, index) => mkdir(path.join(dir, `scene-${String(index).padStart(3, "0")}`))));
  const redraw = makeHistoryRedraw({ dir, shots: manifest.shots, directorShots: source.shots, renderers, redrawnArt });
  for (const [shotId, replacement] of Object.entries(draft.imageReplacements)) {
    if (replacement.kind === "ai") {
      await redraw(shotId, replacement.note);
      continue;
    }
    const file = path.join(dir, replacement.name);
    await writeFile(file, await loadManualImage({ videoId, sourceAssetId: source.assetId, replacement }));
    redrawnArt.set(shotId, { file, title: "Ảnh chủ kênh tải lên", artist: "", url: "", license: "", synthetic: true });
  }

  const manualEffects = manifest.manualEffects || ops.some(({ type }) => ["addSfx", "moveSfx", "removeSfx"].includes(type));
  const { rerender, currentSceneFiles, currentMotion } = makeHistoryRerender({
    dir, shots: manifest.shots, directorShots: source.shots, places, renderers, sceneFiles,
    images, narration, baseline: manifest.baseline, redrawnArt,
    manualEffects, sourceMedia,
  });
  const file = await rerender(changedIds, edl);
  const revision = await runQcAndRevise({
    videoId, channel: "lich-su", file, shots: source.shots, edl,
    cues: source.cues, seconds: source.seconds + source.bodyOffset,
    coldOpen: source.bodyOffset > 0 ? { seconds: source.bodyOffset, shotIds: edl.coldOpen.shotIds } : undefined,
    manualReview: ownerNote ? "whole" : manualReviewScope({ source, ops, changedIds }),
    context: ownerNote ? `Rà soát bản sửa tự động của "${title}" theo ghi chú chủ kênh: ${ownerNote}` : `Bản chỉnh tay của video lịch sử: ${title}.`,
    lessons: await lessonsFor({ role: "film-editor", channel: "lich-su" }), provider: textProvider(), rerender, recorder,
    policy: await publishPolicy("lich-su"), thresholds: await loadQcThresholds(),
  });
  return {
    kind: "lich-su" as const, revision, edl, shots: manifest.shots, sceneFiles: currentSceneFiles(), narration,
    places, baseline: manifest.baseline, images, manualEffects, renderer, art: new Map([...sourceMedia.art, ...redrawnArt]), motion: currentMotion(), changedCount: changedIds.length,
  };
}
