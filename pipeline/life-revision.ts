// Vòng sửa QC → Film Editor → dựng lại đoạn lỗi (spec §8.3) cho kênh CHUYỆN ĐỜI — bám đúng quy ước đã duyệt ở
// Task 11 (lịch sử, `pipeline/crew/revision.ts` + `pipeline/history-revision.ts`): giữ bản điểm cao nhất qua các
// vòng (ưu tiên QC MÁY đạt), lỗi giữa vòng sửa không làm mất video, mỗi vòng ghi file riêng, dọn file vòng thua.
// Khác lịch sử: KHÔNG cold open, KHÔNG vẽ lại ảnh (`redraw` bỏ trống), KHÔNG kernel Kaggle cho vòng sửa (CPU
// tại chỗ, spec §8.2–8.4).
//
// Fix round 1 (review): bản đầu CPU-rebuild TOÀN BỘ video ở vòng sửa đầu tiên khi vòng 0 dựng trên Kaggle
// (NVENC, 1 lượt, không để lại file theo nhóm) — ~400 phút cho video 90 phút, vượt timeout job 355 phút →
// MẤT VIDEO (critical). Thiết kế lại: vòng sửa không cần biết vòng 0 dựng bằng CPU hay Kaggle — mỗi NHÓM
// (`GROUP_SIZE` cảnh, ranh giới LUÔN là cắt thẳng — `fadesToNext` trả false ở cuối mỗi nhóm) có một clip GRADE
// SẴN (đã màu + đốt phụ đề, KHÔNG tiếng) riêng, lấy LẦN ĐẦU từ bản vòng 0 (`o.file`, trích đúng khoảng giây của
// nhóm bằng seek chính xác — rẻ, không giải mã cả video) hoặc dựng mới (nhóm bị Film Editor vá). Clip này tồn
// qua NHIỀU vòng, ĐỘC LẬP với file lắp ráp mỗi vòng (`long.r<N>.mp4`, có thể bị `discardRound` xoá khi thua) —
// không bao giờ mất nội dung nhóm dù vòng lắp ráp nó từng bị xoá. Ghép mọi clip nhóm bằng 1 lượt concat FILTER
// (không phải concat demuxer `-c copy` — nhóm trích từ Kaggle/NVENC khác SPS/PPS với nhóm CPU libx264, demuxer
// copy sẽ lỗi) rồi gắn tiếng NGUYÊN VẸN của vòng 0 (`-c:a copy`, không bao giờ trộn lại — giọng/nhạc/ducking
// không đổi qua vòng sửa).
import { rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { VideoQc } from "@/db/schema";
import type { TextProvider } from "@/lib/ai/types";
import { lessonsFor } from "@/lib/crew/lessons";
import { shotIdOf, type Edl } from "@/lib/crew/edl";
import { publishPolicy } from "@/lib/crew/publish-policy";
import type { QcDecision } from "@/lib/crew/qc-score";
import { notify } from "@/lib/notify";
import { qcCoverageWarning, qcHeldOrRejectWarning, qcKeptProblems, type QcSummaryInput } from "./crew/qc-outcome";
import { runQcAndRevise, videoQcFromRevision, type RerenderFn } from "./crew/revision";
import type { CrewRecorder } from "./crew";
import { duration, ffmpeg, pool, streamSignature } from "./ffmpeg";
import { assBurnFilter, clipShot, crossfadeGroup, lifeDirectorShots, NORMAL, shot, videoGradeFilter, xfadeNameOf, type Narration, type Quality } from "./render";
import { cuesForSegment, toAss, type Cue } from "./text";
import { fadesToNext, GROUP_SIZE, planLongShots, type PlannedShot, type ShotFrame } from "./render-timeline";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { promptText } from "@/lib/prompts/store";

/** Tiền tố "s" của `shotIdOf` (edl.ts) — bóc lại số thứ tự ảnh từ shotId để biết nhóm nào bị vá. */
const SHOT_ID_PREFIX_LENGTH = 1;

function imageIndexOfShotId(shotId: string): number {
  return Number(shotId.slice(SHOT_ID_PREFIX_LENGTH));
}

/** Một nhóm crossfade (`GROUP_SIZE` cảnh, `render-timeline.ts`) trên dòng thời gian CUỐI. Ranh giới nhóm LUÔN
 * là cắt thẳng (`fadesToNext` trả `false` ở cuối mỗi nhóm — xem `render-timeline.ts`), nên `startSec`/`endSec`
 * = tổng `seconds` DANH NGHĨA (không cộng đệm crossfade nội bộ nhóm) của các shot trước/trong nhóm — ổn định
 * suốt vòng sửa vì KHÔNG phụ thuộc EDL (chỉ `scenes`/`actions`/`shotSeconds` quyết định số shot mỗi ảnh). */
export type ShotGroup = { index: number; start: number; end: number; startSec: number; endSec: number; images: number[] };

/** Chia `shots` (từ `planLongShots`, KHÔNG cần EDL — biên nhóm không đổi theo EDL) thành các nhóm `GROUP_SIZE`
 * cảnh kèm mốc giây trên dòng thời gian cuối — đúng cách `buildVideo` ghép crossfade. */
export function groupPlannedShots(shots: Pick<PlannedShot, "image" | "seconds">[]): ShotGroup[] {
  const groups: ShotGroup[] = [];
  let elapsed = 0;
  for (let start = 0; start < shots.length; start += GROUP_SIZE) {
    const end = Math.min(start + GROUP_SIZE, shots.length);
    const startSec = elapsed;
    for (let j = start; j < end; j++) elapsed += shots[j].seconds;
    groups.push({ index: groups.length, start, end, startSec, endSec: elapsed, images: [...new Set(shots.slice(start, end).map((s) => s.image))] });
  }
  return groups;
}

/** Nhóm nào chứa ít nhất một ảnh trong `shotIds` (EDL vừa vá) — đây là các nhóm phải dựng lại. */
export function affectedGroupIndexes(groups: ShotGroup[], shotIds: string[]): number[] {
  const images = new Set(shotIds.map(imageIndexOfShotId).filter((i) => Number.isInteger(i)));
  return groups.filter((g) => g.images.some((i) => images.has(i))).map((g) => g.index);
}

/** Kế hoạch MỘT vòng sửa: nhóm nào phải DỰNG LẠI (chứa ảnh vừa vá) — thuần, chứng minh được "chỉ nhóm chứa
 * shot đổi được dựng lại" không cần ffmpeg (test đếm trực tiếp trên kết quả hàm này). */
export type RevisionSegmentPlan = { group: ShotGroup; rebuild: boolean };

/** Đánh dấu `rebuild` cho mọi nhóm, ĐÚNG THỨ TỰ dòng thời gian — `makeLifeRerender` dùng để quyết định dựng
 * lại hay trích từ bản vòng trước, không phải đoán lại logic này lần nữa. */
export function planRevisionSegments(groups: ShotGroup[], shotIds: string[]): RevisionSegmentPlan[] {
  const affected = new Set(affectedGroupIndexes(groups, shotIds));
  return groups.map((group) => ({ group, rebuild: affected.has(group.index) }));
}

/** Số shot dựng song song trong 1 nhóm (đồng bộ với `buildVideo`, `pipeline/render.ts`). */
const GROUP_SHOT_POOL = 4;
/** Đổi ms sang giây cho dòng log `⏱`. */
const MS_PER_SECOND = 1000;
/** CRF cho mọi clip nhóm (dựng lại hay trích) — CÙNG MỘT giá trị (xem `REVISION_ENCODE_ARGS`). */
const GROUP_REENCODE_CRF = 18;

/**
 * Tham số mã hoá CỐ ĐỊNH (profile/level/crf/preset/pix_fmt) dùng cho MỌI clip nhóm — dựng lại (grade+phụ đề)
 * HAY trích từ bản vòng 0 — để chúng CÙNG SPS/PPS, ghép được bằng concat DEMUXER (`-c copy`, rẻ, không mã hoá
 * lại lần 2) thay vì concat FILTER (giải mã lại toàn bộ video). Review Task 11b round 2: trước đây mỗi clip
 * dùng CRF khác nhau tuỳ `Quality` của video — tuy CRF không tự làm lệch SPS/PPS, cố định luôn mọi tham số mã
 * hoá loại hẳn rủi ro lệch do khác cấu hình (preset/profile/level ảnh hưởng B-frame/ref frame, CÓ mã vào SPS).
 */
const REVISION_ENCODE_ARGS = ["-profile:v", "high", "-level:v", "4.1", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", String(GROUP_REENCODE_CRF)];

/** Kích thước/khung hình đích mọi clip nhóm PHẢI khớp. */
export type GroupFormat = { w: number; h: number; fps: number };

/** Lọc chuẩn hoá kích thước/fps/SAR về ĐÚNG `target` — dùng chung cho bước trích (lồng vào MỘT lệnh ffmpeg,
 * không tách riêng — review round 2: trước đây trích rồi mã hoá lại 2 lần) và cho `reencodeGroup`. */
function normalizeFilter(target: GroupFormat): string {
  return `scale=${target.w}:${target.h},setsar=1,fps=${target.fps}`;
}

/** Mã hoá lại MỘT clip cho khớp ĐÚNG kích thước/fps/pix_fmt/SPS-PPS mục tiêu — dùng khi 1 clip (hiếm, phòng
 * hộ) lệch thông số so với phần còn lại, PHẢI chuẩn hoá riêng (không gộp được vào lệnh dựng/trích gốc). Export
 * để test trực tiếp (`streamSignature` trước/sau, review Task 11b round 1 I2). */
export async function reencodeGroup(file: string, target: GroupFormat): Promise<void> {
  const normalized = file.replace(/\.mp4$/, ".norm.mp4");
  await ffmpeg(["-i", file, "-vf", normalizeFilter(target), ...REVISION_ENCODE_ARGS, "-an", normalized]);
  await rm(file, { force: true });
  await rename(normalized, file);
}

/** Đầu vào `extractGroupSpan` — gộp 5 tham số nghiệp vụ rời thành input object. */
type ExtractGroupSpanInput = { file: string; from: number; to: number; out: string; target: GroupFormat };

/**
 * Trích đúng khoảng `[from, to)` từ `file` (bản vòng 0, đã grade+phụ đề+trộn tiếng, CÓ THỂ dựng trên Kaggle/
 * NVENC) RỒI chuẩn hoá kích thước/fps/SAR về `target` TRONG CÙNG MỘT lệnh ffmpeg (review Task 11b round 2:
 * trước đây trích xong còn mã hoá lại lần 2 bằng `reencodeGroup` — 1 lệnh thay 2 là đủ, scale/setsar/fps nằm
 * ngay trong `-vf` của chính lệnh trích). Seek TRƯỚC `-i` (ffmpeg mặc định accurate seek: nhảy gần mốc rồi
 * giải mã bù phần lẻ, KHÔNG giải mã từ đầu file — critical Task 11b round 1). Không giữ tiếng — tiếng lấy
 * nguyên từ vòng 0 ở bước ghép cuối (`muxRevisionAudio`), không bao giờ trộn lại.
 */
async function extractGroupSpan(o: ExtractGroupSpanInput): Promise<void> {
  await ffmpeg(["-ss", o.from.toFixed(3), "-to", o.to.toFixed(3), "-i", o.file, "-vf", normalizeFilter(o.target), ...REVISION_ENCODE_ARGS, "-an", o.out]);
}

type GroupRebuildCtx = {
  dir: string; name: string; tag: string; w: number; h: number; fontSize: number; marginV: number; quality: Quality;
  imgOf: (imageIndex: number) => string; cues: Cue[]; motionClips?: ReadonlyMap<number, string>;
};

/**
 * Dựng lại MỘT nhóm bị Film Editor vá: shot riêng (pool `GROUP_SHOT_POOL`, đồng bộ `buildVideo`) + crossfade,
 * rồi grade màu + đốt phụ đề ĐÚNG khoảng giây của nhóm (`cuesForSegment` tự quy cue về giây LOCAL của nhóm,
 * giống `segmentSubs` ở `render.ts`) — KHÔNG trộn tiếng (xem TSDoc đầu file). Mã hoá bước cuối dùng
 * `REVISION_ENCODE_ARGS` (CỐ ĐỊNH, giống `extractGroupSpan`) để ghép bằng concat demuxer `-c copy` được.
 */
async function buildGradedGroupClip(ctx: GroupRebuildCtx, group: ShotGroup, shots: PlannedShot[]): Promise<string> {
  const rebuildStarted = Date.now();
  const indexes = Array.from({ length: group.end - group.start }, (_, k) => group.start + k);
  const clips = await pool(indexes, GROUP_SHOT_POOL, async (j) => {
    const sh = shots[j];
    const seconds = sh.seconds + (fadesToNext(j, shots.length) ? shots[j + 1].fade : 0);
    const file = path.join(ctx.dir, `${ctx.name}-shot${ctx.tag}-${String(j).padStart(3, "0")}.mp4`);
    const motionClip = sh.k === 0 ? ctx.motionClips?.get(sh.image) : undefined;
    if (motionClip) {
      await clipShot({ clip: motionClip, out: file, seconds, w: ctx.w, h: ctx.h, quality: ctx.quality, grade: sh.grade });
    } else {
      await shot(ctx.imgOf(sh.image), file, seconds, ctx.w, ctx.h, sh.motion, ctx.quality, undefined, sh.frame, sh.zoom, sh.grade);
    }
    return { file, seconds, fade: sh.fade, fx: xfadeNameOf(sh.fx) };
  });
  const silentClip = path.join(ctx.dir, `${ctx.name}-group-silent${ctx.tag}-${group.index}.mp4`);
  await crossfadeGroup(clips, silentClip);
  await Promise.all(clips.map((c) => rm(c.file, { force: true }).catch(() => {})));

  const localCues = cuesForSegment(ctx.cues, group.startSec, group.endSec);
  const assFile = path.join(ctx.dir, `${ctx.name}-group${ctx.tag}-${group.index}.ass`);
  await writeFile(assFile, toAss(localCues, { width: ctx.w, height: ctx.h, fontSize: ctx.fontSize, marginV: ctx.marginV, karaoke: true }));
  const graded = path.join(ctx.dir, `${ctx.name}-group${ctx.tag}-${group.index}.mp4`);
  await ffmpeg([
    "-i", silentClip, "-vf", `${videoGradeFilter(ctx.quality)}${assBurnFilter(assFile)},${normalizeFilter({ w: ctx.w, h: ctx.h, fps: ctx.quality.fps })}`,
    ...REVISION_ENCODE_ARGS, "-an", graded,
  ]);
  await Promise.all([rm(silentClip, { force: true }), rm(assFile, { force: true })].map((p) => p.catch(() => {})));
  console.log(`⏱ vòng sửa: dựng lại nhóm ${group.index} (${indexes.length} cảnh) ${((Date.now() - rebuildStarted) / MS_PER_SECOND).toFixed(1)}s`);
  return graded;
}

/** Ghép N clip nhóm (thứ tự đúng dòng thời gian) bằng concat DEMUXER (`-c copy`, KHÔNG mã hoá lại — rẻ): chỉ
 * AN TOÀN khi mọi clip CÙNG chữ ký codec/kích thước/fps (`REVISION_ENCODE_ARGS`/`normalizeFilter` đã cố định
 * nên luôn đúng ở đường thường — `joinGroupClips` kiểm trước khi gọi hàm này). */
async function concatDemuxerJoin(files: string[], dir: string, name: string, tag: string): Promise<string> {
  const list = path.join(dir, `${name}-groups${tag}.txt`);
  await writeFile(list, files.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"));
  const out = path.join(dir, `${name}-silent${tag}.mp4`);
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", out]);
  await rm(list, { force: true }).catch(() => {});
  return out;
}

/** Ghép N clip nhóm bằng 1 lượt concat FILTER (giải mã lại TOÀN BỘ, chậm hơn demuxer) — CHỈ dùng khi
 * `joinGroupClips` phát hiện clip lệch chữ ký (không nên xảy ra ở đường thường, mọi clip đã cùng
 * `REVISION_ENCODE_ARGS`/`normalizeFilter` — đây là lưới an toàn, không phải đường chính). */
async function concatFilterJoin(files: string[], dir: string, name: string, tag: string): Promise<string> {
  const out = path.join(dir, `${name}-silent${tag}.mp4`);
  const inputs = files.flatMap((f) => ["-i", f]);
  const graph = `${files.map((_, i) => `[${i}:v]`).join("")}concat=n=${files.length}:v=1:a=0[v]`;
  await ffmpeg([...inputs, "-filter_complex", graph, "-map", "[v]", ...REVISION_ENCODE_ARGS, out]);
  return out;
}

/** Ghép clip nhóm: so `streamSignature` của TẤT CẢ clip trước — khớp hết thì ghép `-c copy` (rẻ, đường thường
 * vì mọi clip cùng `REVISION_ENCODE_ARGS`); lệch (hiếm, phòng hộ — review Task 11b round 2) thì mới giải mã
 * lại bằng concat FILTER, không ghép liều bằng `-c copy` khi chữ ký không khớp (hỏng file). */
async function joinGroupClips(files: string[], dir: string, name: string, tag: string): Promise<string> {
  const signatures = await Promise.all(files.map(streamSignature));
  const allMatch = signatures.every((s) => s === signatures[0]);
  return allMatch ? concatDemuxerJoin(files, dir, name, tag) : concatFilterJoin(files, dir, name, tag);
}

/** Gắn tiếng NGUYÊN VẸN từ vòng 0 (`round0File`) vào video câm vừa ghép — `-c:a copy`, KHÔNG BAO GIỜ trộn lại
 * (giọng/nhạc/ducking không đổi qua vòng sửa, spec §8.3 — xem TSDoc đầu file). */
async function muxRevisionAudio(silentVideo: string, round0File: string, out: string): Promise<void> {
  await ffmpeg(["-i", silentVideo, "-i", round0File, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "copy", "-shortest", out]);
}

export type LifeRerenderInput = {
  dir: string;
  name: string;
  /** Bản dựng vòng 0 (đã grade+phụ đề+trộn tiếng — CPU hoặc Kaggle, không quan trọng) — nguồn DUY NHẤT cho
   * tiếng (mọi vòng, `-c:a copy`) và cho nội dung nhóm CHƯA TỪNG bị vá (trích bằng seek chính xác). Vòng sửa
   * KHÔNG được sửa/ghi đè file này. */
  file: string;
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
  /** Ảnh đã vẽ sẵn của vòng 0 — chuyện đời KHÔNG vẽ lại ảnh ở vòng sửa, chỉ đổi máy quay/chuyển cảnh EDL. */
  imgOf: (imageIndex: number) => string;
  motionClips?: ReadonlyMap<number, string>;
};

export type LifeRerender = {
  rerender: RerenderFn;
  discardRound: (file: string) => Promise<void>;
  /** Xoá MỌI clip nhóm còn giữ trong closure (`groupFiles`) — gọi khi vòng sửa đã xong (`runLifeRevision`,
   * `finally`) để không để lại clip nhóm mồ côi trên đĩa (review Task 11b round 2: khác file lắp ráp mỗi
   * vòng, các clip này KHÔNG được `discardRound` của `runQcAndRevise` dọn). */
  dispose: () => Promise<void>;
};

/**
 * Dựng `RerenderFn`/`discardRound` cho vòng sửa chuyện đời (đưa vào `runQcAndRevise`, `pipeline/crew/revision.ts`).
 * Theo dõi clip GRADE SẴN (đã màu+phụ đề, không tiếng) của MỖI NHÓM trong closure (`groupFiles`) — nhóm nào
 * CHƯA TỪNG bị vá thì clip của nó được trích MỘT LẦN từ `o.file` (lười, chỉ trích khi lần đầu cần tới, rồi
 * dùng lại mãi); nhóm bị vá thì dựng lại clip mới, XOÁ clip cũ của đúng nhóm đó (không phải file lắp ráp —
 * file lắp ráp mỗi vòng do `discardRound` của `runQcAndRevise` quản lý riêng, xem TSDoc đầu file).
 */
export function makeLifeRerender(o: LifeRerenderInput): LifeRerender {
  const baseShots = planLongShots({ scenes: o.scenes, actions: o.actions, shotSeconds: o.shotSeconds, frames: o.frames });
  const groups = groupPlannedShots(baseShots);
  const quality = o.quality ?? NORMAL;
  const target: GroupFormat = { w: o.w, h: o.h, fps: quality.fps };
  const groupFiles: (string | undefined)[] = groups.map(() => undefined);
  let round = 0;

  const rerender: RerenderFn = async (shotIds, edl) => {
    round++;
    const tag = `.r${round}`;
    const roundStarted = Date.now();
    const shots = planLongShots({ scenes: o.scenes, actions: o.actions, shotSeconds: o.shotSeconds, frames: o.frames, edl });
    const heroShots = new Set(edl.shots.filter((shot) => shot.emphasis.includes("hero_clip")).map((shot) => shot.shotId));
    const motionClips = new Map([...(o.motionClips ?? [])].filter(([image]) => heroShots.has(shotIdOf(image))));
    const plan = planRevisionSegments(groups, shotIds);

    for (const { group, rebuild } of plan) {
      if (rebuild) {
        const old = groupFiles[group.index];
        groupFiles[group.index] = await buildGradedGroupClip({ dir: o.dir, name: o.name, tag, w: o.w, h: o.h, fontSize: o.fontSize, marginV: o.marginV, quality, imgOf: o.imgOf, cues: o.narration.cues, motionClips }, group, shots);
        if (old) await rm(old, { force: true }).catch(() => {});
      } else if (!groupFiles[group.index]) {
        // Chưa từng bị vá ở vòng nào trước đó — lấy từ bản vòng 0 (không bao giờ bị `discardRound` xoá), trích
        // + chuẩn hoá trong CÙNG MỘT lệnh ffmpeg (không mã hoá lại lần 2, xem TSDoc `extractGroupSpan`).
        const extracted = path.join(o.dir, `${o.name}-group${tag}-${group.index}.mp4`);
        await extractGroupSpan({ file: o.file, from: group.startSec, to: group.endSec, out: extracted, target });
        groupFiles[group.index] = extracted;
      }
    }

    const segments = groups.map((g) => groupFiles[g.index]!);
    const silentJoined = await joinGroupClips(segments, o.dir, o.name, tag);
    const out = path.join(o.dir, `${o.name}${tag}.mp4`);
    await muxRevisionAudio(silentJoined, o.file, out);
    await rm(silentJoined, { force: true }).catch(() => {});
    console.log(`⏱ vòng sửa ${round}: ${plan.filter((p) => p.rebuild).length}/${groups.length} nhóm dựng lại — ${((Date.now() - roundStarted) / MS_PER_SECOND).toFixed(1)}s`);
    return out;
  };

  const discardRound = async (file: string) => rm(file, { force: true });
  const dispose = async () => {
    await Promise.all(groupFiles.map((f) => (f ? rm(f, { force: true }).catch(() => {}) : undefined)));
  };
  return { rerender, discardRound, dispose };
}

/** Ngữ cảnh phong cách kênh chuyện đời cho QC AI (spec §8.1), đọc từ kho prompt. */
const lifeQcContext = (): string => promptText(PipelinePromptKey.MetaLifeQcContext);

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
  imgOf: (imageIndex: number) => string;
  motionClips?: ReadonlyMap<number, string>;
  recorder: CrewRecorder;
  provider: TextProvider;
  /** Ghi chú chủ kênh "Trả lại" video này (Studio, Task 12) — thêm vào `context` cho QC AI chú ý đúng chỗ bị trả. */
  returnNote?: string;
};

/**
 * Vòng sửa QC → Film Editor → dựng lại đoạn lỗi cho MỘT video chuyện đời — gọi `runQcAndRevise` với
 * `rerender`/`discardRound` của `makeLifeRerender` (không `redraw` — chuyện đời không vẽ lại ảnh), rồi báo
 * Telegram theo đúng khuôn lịch sử (`pipeline/crew/qc-outcome.ts`). Trả bản TỐT NHẤT đã thấy + `problems`
 * (rỗng = QC cho phép tự đăng), `decision`/`qc` (§8.4, cho người gọi lưu `videos.qc`) cho người gọi
 * (`renderVideo`) cất vào release. Lỗi khi ĐO/BÁO bản đã giữ (đo thời lượng, gửi Telegram) KHÔNG được làm hỏng
 * `renderVideo` — hàm này PHẢI luôn trả về được một bản, dù `runQcAndRevise` tự nó không bao giờ throw.
 */
export async function runLifeRevision(o: RunLifeRevisionInput): Promise<{ file: string; measured: number; problems: string[]; decision: QcDecision; qc: VideoQc }> {
  const shots = lifeDirectorShots(o.scenes);
  const { rerender, discardRound, dispose } = makeLifeRerender({
    dir: o.dir, name: o.name, file: o.file, narration: o.narration, scenes: o.scenes, actions: o.actions,
    w: o.w, h: o.h, fontSize: o.fontSize, marginV: o.marginV, shotSeconds: o.shotSeconds, frames: o.frames, quality: o.quality,
    imgOf: o.imgOf, motionClips: o.motionClips,
  });
  try {
    const context = `${lifeQcContext()} Đề tài: ${o.title}.${o.returnNote ? ` Chủ kênh yêu cầu xem lại: ${o.returnNote}` : ""}`;
    const revision = await runQcAndRevise({
      videoId: o.videoId, channel: "chuyen-doi", file: o.file, shots, edl: o.edl, cues: o.narration.cues, seconds: o.narration.seconds,
      lessons: await lessonsFor({ role: "film-editor", channel: "chuyen-doi" }),
      provider: o.provider, context, policy: await publishPolicy("chuyen-doi"),
      rerender, discardRound, recorder: o.recorder,
      mediaFilesOf: (shotId) => {
        const image = imageIndexOfShotId(shotId);
        return [o.imgOf(image), o.motionClips?.get(image) ?? ""];
      },
      audioFiles: [o.narration.audio],
    });
    const summary: QcSummaryInput = { decision: revision.decision, score: revision.score, issues: revision.issues, machineProblems: revision.machineProblems, errorReason: revision.errorReason };
    const problems = qcKeptProblems(summary);
    const qc = videoQcFromRevision(revision);
    let measured: number;
    try {
      measured = await duration(revision.file);
    } catch (e) {
      console.warn(`⚠ Không đo được thời lượng bản QC giữ lại — dùng ước lượng theo giọng đọc (không mất video): ${e instanceof Error ? e.message : e}`);
      measured = o.narration.seconds;
    }
    try {
      const coverageWarning = qcCoverageWarning(o.videoId, revision.aiCoverage);
      if (coverageWarning) await notify(coverageWarning);
      const heldOrRejectWarning = qcHeldOrRejectWarning(o.videoId, summary);
      if (heldOrRejectWarning) await notify(heldOrRejectWarning);
    } catch (e) {
      console.warn(`⚠ Gửi Telegram báo QC lỗi (không ảnh hưởng video đã giữ): ${e instanceof Error ? e.message : e}`);
    }
    return { file: revision.file, measured, problems, decision: revision.decision, qc };
  } finally {
    await dispose();
  }
}
