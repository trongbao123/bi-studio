import { z } from "zod";
import { CAMERA_MOVES, GRADES, SFX_TYPES, TRANSITION_TYPES, type ChannelId } from "./channel-style";
import { COLD_OPEN_SHOT_MAX } from "./history-defaults";
import { clampEdl, type DirectorShot, type Edl, type EdlShot } from "./edl";

export const MAX_IMAGE_NOTE_LENGTH = 400;
const MAX_ASSET_NAME_LENGTH = 96;
const shotId = z.string().min(1).max(20);
const index = z.number().int().nonnegative();

export const imageReplacementSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ai"), note: z.string().trim().min(1).max(MAX_IMAGE_NOTE_LENGTH) }),
  z.object({
    kind: z.literal("asset"),
    name: z.string().max(MAX_ASSET_NAME_LENGTH).regex(/^manual-image-[a-f0-9]{32}\.(?:jpg|png|webp)$/),
  }),
]);

export const edlEditOpSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("setTransition"), shotId,
    transition: z.object({ type: z.enum(TRANSITION_TYPES), seconds: z.number() }),
  }),
  z.object({
    type: z.literal("setCamera"), shotId,
    camera: z.object({ move: z.enum(CAMERA_MOVES), zoomFrom: z.number(), zoomTo: z.number() }),
  }),
  z.object({ type: z.literal("setGrade"), shotId, grade: z.enum(GRADES) }),
  z.object({
    type: z.literal("setMusic"), index,
    music: z.object({ from: z.number(), to: z.number(), mood: z.string(), gain: z.number(), swellAt: z.array(z.number()), dropAt: z.array(z.number()) }),
  }),
  z.object({
    type: z.literal("addSfx"),
    event: z.object({ type: z.enum(SFX_TYPES), at: z.number(), duration: z.number(), gain: z.number() }),
  }),
  z.object({ type: z.literal("moveSfx"), index, at: z.number() }),
  z.object({ type: z.literal("removeSfx"), index }),
  z.object({ type: z.literal("setColdOpen"), shotIds: z.array(shotId) }),
  z.object({ type: z.literal("replaceImage"), shotId, source: imageReplacementSchema }),
]);

export type EdlEditOp = z.infer<typeof edlEditOpSchema>;
type ImageReplacement = z.infer<typeof imageReplacementSchema>;
export type ManualEdl = { edl: Edl; imageReplacements: Record<string, ImageReplacement> };

type EditContext = { channel: ChannelId; shots: DirectorShot[]; seconds: number; bodyOffset?: number };
type ApplyEditInput = EditContext & { draft: ManualEdl; op: EdlEditOp };
type ShotStyleOp = Extract<EdlEditOp, { type: "setTransition" | "setCamera" | "setGrade" }>;

function editShotStyle(shot: EdlShot, op: ShotStyleOp): EdlShot {
  switch (op.type) {
    case "setTransition": return { ...shot, transitionIn: op.transition };
    case "setCamera": return { ...shot, camera: op.camera };
    case "setGrade": return { ...shot, grade: op.grade };
  }
}

function requireArrayIndex(length: number, index: number) {
  if (!Number.isSafeInteger(index) || index < 0 || index >= length) throw new Error("Mục cần sửa không còn trong bản dựng.");
}

/** Chỉ thay đổi track đích. Việc kẹp một thao tác chỉnh tay không ghi lại các track khác của bản nguồn. */
export function applyEdit({ draft, op, channel, seconds, shots, bodyOffset }: ApplyEditInput): ManualEdl {
  const { edl, imageReplacements } = draft;
  if ("shotId" in op && !shots.some(({ id }) => op.shotId === id)) {
    throw new Error(`Không tìm thấy cảnh ${op.shotId} trong bản nguồn.`);
  }
  switch (op.type) {
    case "setTransition":
    case "setCamera":
    case "setGrade": {
      const editedShots = edl.shots.map((shot) => shot.shotId === op.shotId ? editShotStyle(shot, op) : shot);
      const { edl: checked } = clampEdl({ ...edl, shots: editedShots }, shots, channel, seconds);
      const editedShot = checked.shots.find((shot) => shot.shotId === op.shotId);
      return { ...draft, edl: { ...edl, shots: edl.shots.map((shot) => shot.shotId === op.shotId ? (editedShot ?? shot) : shot) } };
    }
    case "setMusic": {
      if (op.index > edl.music.length) throw new Error("Đoạn nhạc cần sửa không còn trong bản dựng.");
      const music = [...edl.music];
      music[op.index] = op.music;
      return { ...draft, edl: { ...edl, music: clampEdl({ ...edl, music }, shots, channel, seconds).edl.music } };
    }
    case "addSfx":
    case "moveSfx":
    case "removeSfx": {
      const sfx = [...edl.sfx];
      if (op.type === "addSfx") sfx.push(op.event);
      else {
        requireArrayIndex(sfx.length, op.index);
        if (op.type === "removeSfx") sfx.splice(op.index, 1);
        else sfx[op.index] = { ...sfx[op.index], at: op.at };
      }
      return { ...draft, edl: { ...edl, sfx: clampEdl({ ...edl, sfx }, shots, channel, seconds).edl.sfx } };
    }
    case "setColdOpen": {
      if (channel !== "lich-su" || !edl.coldOpen.seconds) throw new Error("Video không có đoạn mở đầu để chỉnh.");
      const shotIds = [...new Set(op.shotIds)];
      const selected = new Set(shotIds);
      if (shots.filter(({ id }) => selected.has(id)).length !== shotIds.length) {
        throw new Error("Cảnh mở đầu không còn trong bản nguồn.");
      }
      const coldOpen = { shotIds, seconds: edl.coldOpen.seconds };
      const { edl: checked } = clampEdl({ ...edl, coldOpen }, shots, channel, seconds);
      const editedDuration = Math.min(COLD_OPEN_SHOT_MAX * shotIds.length, checked.coldOpen.seconds);
      const originalDuration = bodyOffset ?? Math.min(COLD_OPEN_SHOT_MAX * edl.coldOpen.shotIds.length, edl.coldOpen.seconds);
      if (editedDuration !== originalDuration || checked.coldOpen.shotIds.join() !== shotIds.join()) {
        throw new Error("Chọn đủ cảnh để giữ nguyên thời lượng mở đầu.");
      }
      return { ...draft, edl: { ...edl, coldOpen: checked.coldOpen } };
    }
    case "replaceImage": {
      const target = shots.find(({ id }) => id === op.shotId);
      if (channel === "lich-su" && target?.kind !== "art") throw new Error("Chỉ cảnh minh họa có thể đổi ảnh.");
      return { ...draft, imageReplacements: { ...imageReplacements, [op.shotId]: op.source } };
    }
  }
}

type ChangedEdlShotsInput = { before: ManualEdl; after: ManualEdl; shots: readonly DirectorShot[] };

function visualStyle(shot: EdlShot | undefined, image: ImageReplacement | undefined) {
  return JSON.stringify([shot?.camera, shot?.transitionIn, shot?.grade, image]);
}

/** Trả id của cảnh cần dựng lại hình. Nhạc, SFX và mở đầu được ghép ở hậu kỳ. */
export function changedEdlShots({ before, after, shots }: ChangedEdlShotsInput): string[] {
  const beforeById = new Map(before.edl.shots.map((shot) => [shot.shotId, shot]));
  const afterById = new Map(after.edl.shots.map((shot) => [shot.shotId, shot]));
  return shots.filter(({ id }) =>
    visualStyle(beforeById.get(id), before.imageReplacements[id]) !==
    visualStyle(afterById.get(id), after.imageReplacements[id]),
  ).map(({ id }) => id);
}

type ApplyEdlOperationsInput = EditContext & { edl: Edl; ops: readonly EdlEditOp[] };

/** Tái hiện nháp từ chính bản nguồn đã xuất. */
export function applyEdlOperations({ edl, ops, ...context }: ApplyEdlOperationsInput): ManualEdl {
  return ops.reduce<ManualEdl>((draft, op) => applyEdit({ ...context, draft, op }), { edl, imageReplacements: {} });
}
