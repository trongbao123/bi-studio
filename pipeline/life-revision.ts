// Vòng sửa QC → Film Editor → dựng lại đoạn lỗi (spec §8.3) cho kênh CHUYỆN ĐỜI — bám đúng quy ước đã duyệt ở
// Task 11 (lịch sử, `pipeline/crew/revision.ts` + `pipeline/history-revision.ts`): giữ bản điểm cao nhất qua các
// vòng (ưu tiên QC MÁY đạt), lỗi giữa vòng sửa không làm mất video, mỗi vòng ghi file riêng, dọn file vòng thua.
// Khác lịch sử: KHÔNG cold open, KHÔNG vẽ lại ảnh (`redraw` bỏ trống — chuyện đời chỉ đổi máy quay/chuyển cảnh
// EDL, không vẽ lại minh họa), KHÔNG kernel Kaggle cho vòng sửa (CPU tại chỗ, spec §8.2–8.4).
//
// Một "shot" Film Editor = MỘT ẢNH/scene (`shotIdOf(imageIndex)`, xem `pipeline/crew/director-shots.ts`), đúng
// chỉ số `planLongShots` dùng để xếp cảnh. Ảnh bị vá kéo theo dựng lại CHỈ nhóm crossfade (`GROUP_SIZE` cảnh,
// `render-timeline.ts`, giống `buildVideo`) chứa ảnh đó bằng CPU (`shot`/`clipShot` + `crossfadeGroup`, tái
// dùng nguyên hàm của `buildVideo`); nhóm khác giữ nguyên file đã có (bản vòng 0 dựng bằng CPU) hoặc phải dựng
// CPU một lần (bản vòng 0 dựng trên Kaggle — không để lại file theo nhóm để tái dùng, xem TSDoc
// `LifeRerenderInput.baseGroups`). Ghép lại bằng concat `-c copy` (mọi nhóm cùng `crossfadeGroup`, cùng thông
// số mã hoá — kiểm bằng `streamSignature` trước khi ghép, lệch thì encode lại nhóm cho khớp, phòng nhóm cũ từ
// một bản dựng chất lượng khác lẫn vào). "Trộn lại tiếng đã trộn sẵn" = gọi lại ĐÚNG `muxFinalVideo` (bước cuối
// của `buildVideo`, không tính lại đồ thị âm thanh khác) trên bản `silent` mới — giọng đọc/nhạc/ducking không
// đổi qua vòng sửa, chỉ máy quay/chuyển cảnh EDL đổi.
import { rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { TextProvider } from "@/lib/ai/types";
import type { Edl } from "@/lib/crew/edl";
import { notify } from "@/lib/notify";
import { qcCoverageWarning, qcHeldOrRejectWarning, qcKeptProblems, type QcSummaryInput } from "./crew/qc-outcome";
import { runQcAndRevise, type RerenderFn } from "./crew/revision";
import type { CrewRecorder } from "./crew";
import { duration, ffmpeg, streamSignature } from "./ffmpeg";
import { crossfadeGroup, lifeDirectorShots, muxFinalVideo, NORMAL, shot, xfadeNameOf, type Narration, type Quality } from "./render";
import { fadesToNext, GROUP_SIZE, planLongShots, type PlannedShot, type ShotFrame } from "./render-timeline";

/** Tiền tố "s" của `shotIdOf` (edl.ts) — bóc lại số thứ tự ảnh từ shotId để biết nhóm nào bị vá. */
const SHOT_ID_PREFIX_LENGTH = 1;

function imageIndexOfShotId(shotId: string): number {
  return Number(shotId.slice(SHOT_ID_PREFIX_LENGTH));
}

/** Một nhóm crossfade (`GROUP_SIZE` cảnh, `render-timeline.ts`) của kế hoạch cảnh chuyện đời. Biên nhóm (chỉ
 * số shot KẾ HOẠCH, không phải ảnh) chỉ phụ thuộc `scenes`/`actions`/`shotSeconds` (số shot mỗi ảnh) — EDL chỉ
 * đổi máy quay/chuyển cảnh của shot, không đổi SỐ shot mỗi ảnh, nên nhóm ổn định suốt vòng sửa dù EDL đổi. */
export type ShotGroup = { index: number; start: number; end: number; images: number[] };

/** Chia `shots` (từ `planLongShots`) thành các nhóm `GROUP_SIZE` cảnh — đúng cách `buildVideo` ghép crossfade. */
export function groupPlannedShots(shots: Pick<PlannedShot, "image">[]): ShotGroup[] {
  const groups: ShotGroup[] = [];
  for (let start = 0; start < shots.length; start += GROUP_SIZE) {
    const end = Math.min(start + GROUP_SIZE, shots.length);
    groups.push({ index: groups.length, start, end, images: [...new Set(shots.slice(start, end).map((s) => s.image))] });
  }
  return groups;
}

/** Nhóm nào chứa ít nhất một ảnh trong `shotIds` (EDL vừa vá) — đây là các nhóm phải dựng lại. */
export function affectedGroupIndexes(groups: ShotGroup[], shotIds: string[]): number[] {
  const images = new Set(shotIds.map(imageIndexOfShotId).filter((i) => Number.isInteger(i)));
  return groups.filter((g) => g.images.some((i) => images.has(i))).map((g) => g.index);
}

type GroupBuildCtx = { dir: string; name: string; tag: string; w: number; h: number; quality: Quality; imgOf: (imageIndex: number) => string };

/** Dựng lại các cảnh của MỘT nhóm (shot riêng rồi crossfade) theo `shots` (đã có máy quay/chuyển cảnh EDL mới)
 * — cùng vòng lặp `files`/`crossfadeGroup` của `buildVideo`, chỉ khác phạm vi (một nhóm, không cả video). Xoá
 * file shot con ngay sau khi ghép nhóm xong (review Task 11 round 2: đĩa runner ~14 GB). */
async function buildGroupFile(ctx: GroupBuildCtx, group: ShotGroup, shots: PlannedShot[]): Promise<string> {
  const clips: { file: string; seconds: number; fade: number; fx: string }[] = [];
  for (let j = group.start; j < group.end; j++) {
    const sh = shots[j];
    const img = ctx.imgOf(sh.image);
    const seconds = sh.seconds + (fadesToNext(j, shots.length) ? shots[j + 1].fade : 0);
    const file = path.join(ctx.dir, `${ctx.name}-shot${ctx.tag}-${String(j).padStart(3, "0")}.mp4`);
    await shot(img, file, seconds, ctx.w, ctx.h, sh.motion, ctx.quality, undefined, sh.frame, sh.zoom);
    clips.push({ file, seconds, fade: sh.fade, fx: xfadeNameOf(sh.fx) });
  }
  const out = path.join(ctx.dir, `${ctx.name}-group${ctx.tag}-${group.index}.mp4`);
  await crossfadeGroup(clips, out);
  await Promise.all(clips.map((c) => rm(c.file, { force: true }).catch(() => {})));
  return out;
}

/** Mã hoá lại một nhóm cho khớp thông số chuẩn (`crossfadeGroup` luôn dùng libx264/yuv420p) — chỉ cần khi nhóm
 * đến từ nguồn khác thông số (bản dựng trước đổi `Quality`, hoặc hiếm hơn nữa là còn sót từ bản Kaggle). */
const GROUP_REENCODE_CRF = 18;

async function reencodeGroup(file: string): Promise<void> {
  const reencoded = file.replace(/\.mp4$/, ".fix.mp4");
  await ffmpeg(["-i", file, "-c:v", "libx264", "-preset", "superfast", "-crf", String(GROUP_REENCODE_CRF), "-pix_fmt", "yuv420p", "-an", reencoded]);
  await rm(file, { force: true });
  await rename(reencoded, file);
}

/** Mọi nhóm phải cùng chữ ký codec/kích thước/fps (`streamSignature`, `pipeline/ffmpeg.ts`) để ghép `-c copy`
 * an toàn — nhóm nào lệch so với nhóm ĐẦU (coi là chuẩn, luôn do `crossfadeGroup` CPU dựng) được encode lại
 * cho khớp trước khi ghép. */
async function matchGroupSignatures(files: string[]): Promise<void> {
  if (files.length < 2) return;
  const signatures = await Promise.all(files.map(streamSignature));
  for (let i = 1; i < files.length; i++) if (signatures[i] !== signatures[0]) await reencodeGroup(files[i]);
}

/** Ghép các nhóm theo thứ tự bằng concat `-c copy` (nhanh, không mất chất lượng — đã kiểm chữ ký ở `matchGroupSignatures`). */
async function concatGroups(files: string[], dir: string, name: string, tag: string): Promise<string> {
  const list = path.join(dir, `${name}-groups${tag}.txt`);
  await writeFile(list, files.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"));
  const out = path.join(dir, `${name}-silent${tag}.mp4`);
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", out]);
  return out;
}

export type LifeRerenderInput = {
  dir: string;
  name: string;
  narration: Narration;
  scenes: { start: number; end: number }[];
  actions: boolean[];
  w: number;
  h: number;
  fontSize: number;
  marginV: number;
  shotSeconds?: number;
  frames?: ShotFrame[];
  quality?: Quality;
  music?: string | null;
  noMusic?: boolean;
  musicGain?: number;
  duck?: boolean;
  /** Ảnh đã vẽ sẵn của vòng 0 — chuyện đời KHÔNG vẽ lại ảnh ở vòng sửa, chỉ đổi máy quay/chuyển cảnh EDL. */
  imgOf: (imageIndex: number) => string;
  /** File mỗi nhóm crossfade của bản dựng vòng 0, ĐÚNG THỨ TỰ nhóm — chỉ có khi vòng 0 dựng bằng CPU
   * (`buildVideo`, không qua Kaggle, xem `BuildVideoResult.groups`). Không có (vòng 0 dựng trên Kaggle, không
   * để lại file theo nhóm) thì vòng sửa ĐẦU TIÊN phải tự dựng CPU toàn bộ nhóm một lần (không có gì sẵn để tái
   * dùng) — từ vòng sửa THỨ HAI trở đi mới thực sự chỉ dựng nhóm bị vá. */
  baseGroups?: string[];
};

export type LifeRerender = { rerender: RerenderFn; discardRound: (file: string) => Promise<void> };

/**
 * Dựng `RerenderFn`/`discardRound` cho vòng sửa chuyện đời (đưa vào `runQcAndRevise`, `pipeline/crew/revision.ts`).
 * Theo dõi file mỗi nhóm trong closure (như `makeHistoryRerender` theo dõi `sceneFiles`) — nhóm KHÔNG bị vá vẫn
 * giữ nguyên file của vòng trước, chỉ nhóm bị vá mới dựng lại.
 */
export function makeLifeRerender(o: LifeRerenderInput): LifeRerender {
  const baseShots = planLongShots({ scenes: o.scenes, actions: o.actions, shotSeconds: o.shotSeconds, frames: o.frames });
  const groups = groupPlannedShots(baseShots);
  const quality = o.quality ?? NORMAL;
  const groupFiles: (string | undefined)[] = groups.map((_, i) => o.baseGroups?.[i]);
  let round = 0;

  const rerender: RerenderFn = async (shotIds, edl) => {
    round++;
    const tag = `.r${round}`;
    const shots = planLongShots({ scenes: o.scenes, actions: o.actions, shotSeconds: o.shotSeconds, frames: o.frames, edl });
    const affected = new Set(affectedGroupIndexes(groups, shotIds));
    for (const group of groups) {
      // Nhóm vừa vá PHẢI dựng lại; nhóm chưa từng có file (vòng 0 dựng trên Kaggle) phải dựng CPU lần đầu để có nội dung ghép.
      if (!affected.has(group.index) && groupFiles[group.index]) continue;
      const old = groupFiles[group.index];
      groupFiles[group.index] = await buildGroupFile({ dir: o.dir, name: o.name, tag, w: o.w, h: o.h, quality, imgOf: o.imgOf }, group, shots);
      if (old) await rm(old, { force: true }).catch(() => {});
    }
    const files = groupFiles as string[];
    await matchGroupSignatures(files);
    const silent = await concatGroups(files, o.dir, o.name, tag);
    const out = path.join(o.dir, `${o.name}${tag}.mp4`);
    const file = await muxFinalVideo({
      dir: o.dir, out, silent, narration: o.narration, w: o.w, h: o.h, fontSize: o.fontSize, marginV: o.marginV,
      music: o.music, noMusic: o.noMusic, musicGain: o.musicGain, duck: o.duck, quality,
    });
    await rm(silent, { force: true }).catch(() => {});
    return file;
  };

  const discardRound = async (file: string) => rm(file, { force: true });
  return { rerender, discardRound };
}

/** Ngữ cảnh phong cách kênh chuyện đời cho QC AI (spec §8.1) — kể ngôi "tôi"/người kể, tĩnh, cảm xúc, không chuyển cảnh giật. */
const LIFE_QC_CONTEXT = "Kênh chuyện đời: kể chuyện đời thường ngôi \"tôi\"/người kể, cảm xúc, tĩnh, chuyển cảnh chỉ crossfade/qua đen, không giật/chớp.";

export type RunLifeRevisionInput = {
  videoId: number;
  title: string;
  /** Bản dựng vòng 0 (đã dựng xong, chưa QC) — KHÔNG gồm mở đầu kiểu Short (`cold`, nếu có): chuyện đời không
   * có cold open trong EDL (spec §8.2), nên mốc QC phải khớp 1-1 với `scenes`/`narration` của THÂN truyện. */
  file: string;
  scenes: { start: number; end: number }[];
  actions: boolean[];
  narration: Narration;
  edl: Edl;
  dir: string;
  name: string;
  w: number;
  h: number;
  fontSize: number;
  marginV: number;
  shotSeconds?: number;
  frames?: ShotFrame[];
  quality?: Quality;
  music?: string | null;
  noMusic?: boolean;
  musicGain?: number;
  duck?: boolean;
  imgOf: (imageIndex: number) => string;
  baseGroups?: string[];
  recorder: CrewRecorder;
  provider: TextProvider;
};

/**
 * Vòng sửa QC → Film Editor → dựng lại đoạn lỗi cho MỘT video chuyện đời — gọi `runQcAndRevise` với
 * `rerender`/`discardRound` của `makeLifeRerender` (không `redraw` — chuyện đời không vẽ lại ảnh), rồi báo
 * Telegram theo đúng khuôn lịch sử (`pipeline/crew/qc-outcome.ts`). Trả bản TỐT NHẤT đã thấy + `problems`
 * (rỗng = QC cho phép tự đăng) cho người gọi (`renderVideo`) cất vào release.
 */
export async function runLifeRevision(o: RunLifeRevisionInput): Promise<{ file: string; measured: number; problems: string[] }> {
  const shots = lifeDirectorShots(o.scenes);
  const { rerender, discardRound } = makeLifeRerender({
    dir: o.dir, name: o.name, narration: o.narration, scenes: o.scenes, actions: o.actions,
    w: o.w, h: o.h, fontSize: o.fontSize, marginV: o.marginV, shotSeconds: o.shotSeconds, frames: o.frames, quality: o.quality,
    music: o.music, noMusic: o.noMusic, musicGain: o.musicGain, duck: o.duck, imgOf: o.imgOf, baseGroups: o.baseGroups,
  });
  const revision = await runQcAndRevise({
    videoId: o.videoId, channel: "chuyen-doi", file: o.file, shots, edl: o.edl, cues: o.narration.cues, seconds: o.narration.seconds,
    lessons: "", provider: o.provider, context: `${LIFE_QC_CONTEXT} Đề tài: ${o.title}.`,
    rerender, discardRound, recorder: o.recorder,
  });
  const summary: QcSummaryInput = { decision: revision.decision, score: revision.score, issues: revision.issues, machineProblems: revision.machineProblems, errorReason: revision.errorReason };
  const problems = qcKeptProblems(summary);
  const measured = await duration(revision.file);
  const coverageWarning = qcCoverageWarning(o.videoId, revision.aiCoverage);
  if (coverageWarning) await notify(coverageWarning);
  const heldOrRejectWarning = qcHeldOrRejectWarning(o.videoId, summary);
  if (heldOrRejectWarning) await notify(heldOrRejectWarning);
  return { file: revision.file, measured, problems };
}
