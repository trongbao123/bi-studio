// Film Editor (Task 5) chỉ QUYẾT ĐỊNH EDL — file này THỰC THI: máy quay/màu theo từng cảnh, nối cảnh bằng
// đúng kiểu chuyển cảnh Film Editor chọn (mực/khói dùng texture `pipeline/assets/transitions/*.png`, đen/mờ
// dùng `xfade`), và quy EDL (nhạc/sfx/mở đầu) về đúng hình dạng mà `history-audio.ts`/`history-coldopen.ts`
// đã dùng hôm nay — hành vi không-AI (`defaultEdl`) phải ra ĐÚNG video như trước khi có EDL.
import path from "node:path";
import { writeFile } from "node:fs/promises";
import { textProvider } from "@/lib/ai";
import type { TransitionType } from "@/lib/crew/channel-style";
import { storedDirectorShots } from "@/lib/crew/analyst";
import { defaultEdl, shotIdOf, type DirectorShot, type Edl } from "@/lib/crew/edl";
import { COLD_OPEN_SHOT_MAX } from "@/lib/crew/history-defaults";
import type { Shot } from "@/lib/story/storyboard";
import type { CrewJobCtx, CrewRecorder } from "./crew";
import { runFilmEditor } from "./crew/film-editor";
import { duration, ffmpeg } from "./ffmpeg";
import { asHistoryMood, pickHistoryTrack, type EdlMusicPlanSegment } from "./history-audio";
import type { Cue } from "./text";

// `cameraFilter`/`gradeFilter` sống ở `scene-grade.ts` (file THUẦN, không AI/DB) để scene-art/card/map import
// được mà không kéo theo Film Editor/crew_jobs ở file này — re-export lại để khớp hợp đồng test Task 6 brief
// (`import { cameraFilter } from "./history-transitions"`).
export { cameraFilter, gradeFilter } from "./scene-grade";

export type TransitionPlanEntry = { index: number; type: TransitionType; seconds: number };

/**
 * Chuyển cảnh cần ghép lại giữa các cảnh đã dựng: bỏ `cut` (nối cắt thẳng bằng `concat -c copy`, không tốn
 * công render lại). `index` là vị trí trong `sceneFiles` của cảnh ĐẾN (chuyển cảnh nằm giữa `sceneFiles[index-1]`
 * và `sceneFiles[index]`) — khớp `EdlShot.transitionIn` (chuyển cảnh gắn vào cảnh đến, không gắn vào cảnh đi).
 */
export function planTransitions(edl: Edl, sceneFiles: string[]): TransitionPlanEntry[] {
  return edl.shots
    .map((shot, index) => ({ index, type: shot.transitionIn.type, seconds: shot.transitionIn.seconds }))
    .filter((entry) => entry.index > 0 && entry.index < sceneFiles.length && entry.type !== "cut" && entry.seconds > 0);
}

const TEXTURE_DIR = path.resolve("pipeline/assets/transitions");
/** Chuyển cảnh có texture riêng (mực/khói) dùng `maskedmerge`; còn lại (đen/mờ) dùng kiểu dựng sẵn của `xfade`. */
const TEXTURE_FOR: Partial<Record<TransitionType, string>> = {
  ink: path.join(TEXTURE_DIR, "ink.png"),
  smoke: path.join(TEXTURE_DIR, "smoke.png"),
};

/** Tên kiểu `xfade` dựng sẵn khớp phong cách kênh (lịch sử chỉ dùng `dip_black`; `crossfade`/`flash` dự phòng cho kênh khác). */
function xfadeTypeFor(type: TransitionType): string {
  if (type === "dip_black") return "fadeblack";
  if (type === "flash") return "fadewhite";
  return "fade";
}

const ENCODE_ARGS = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20"];
/** Cửa sổ tính từ CUỐI cảnh trước để lấy khung hình đóng băng (`-sseof`) — chỉ cần đủ để chắc chắn tóm được
 * khung cuối dù seek không trúng keyframe; KHÔNG phải đọc lại cả cảnh trước (đó là lỗi hiệu năng Task 6 ban đầu). */
const FREEZE_SEEK_WINDOW = 0.5;

/** Đầu vào ghép một cặp cảnh (xfade hoặc texture) tại một điểm chuyển cảnh của `plan`. */
type JoinPairInput = { prev: string; next: string; entry: TransitionPlanEntry; out: string };

/**
 * Đoạn hoà `seconds` giây giữa 2 cảnh: ĐÓNG BĂNG khung cuối của `prev` (seek nhanh bằng `-sseof`, KHÔNG giải mã
 * lại toàn cảnh trước) rồi chồng dần vào đầu `next` — `xfade` (đen/mờ/crossfade) hoặc `maskedmerge` + texture
 * (mực/khói, mask ĐỘNG — xem `maskFor`). Cảnh trước giữ NGUYÊN VẸN trong `joinWithTransitions` (không re-encode);
 * cảnh sau bị cắt mất đúng `seconds` ở đầu (phần đã chuyển vào đoạn hoà) — tổng độ dài = cảnh trước + cảnh sau.
 */
async function renderTransitionBlend({ prev, next, entry, out }: JoinPairInput): Promise<void> {
  const seconds = entry.seconds;
  const texture = TEXTURE_FOR[entry.type];
  // Cảnh trước ngắn hơn cửa sổ seek (hiếm, cảnh rất ngắn) → co cửa sổ lại đúng bằng độ dài thật, tránh `trim`
  // phía dưới xin nhiều hơn những gì `tpad` có, làm đoạn hoà hụt giây.
  const window = Math.min(FREEZE_SEEK_WINDOW, await duration(prev));
  const prevArgs = ["-sseof", `-${window.toFixed(3)}`, "-i", prev];
  const nextArgs = ["-i", next];
  // `frozen`: ĐÚNG `seconds` giây khung cuối của `prev` lặp lại (PTS reset về 0) — bỏ phần ~`window` giây
  // chuyển động thật trước đó (nếu không cắt, đoạn hoà sẽ dài dư ra `window` giây).
  const frozen = `[0:v]tpad=stop_mode=clone:stop_duration=${seconds.toFixed(3)},trim=start=${window.toFixed(3)}:end=${(window + seconds).toFixed(3)},setpts=PTS-STARTPTS`;
  const bhead = `[1:v]trim=start=0:end=${seconds.toFixed(3)},setpts=PTS-STARTPTS[bhead]`;
  if (!texture) {
    const graph = [`${frozen}[frozen]`, bhead, `[frozen][bhead]xfade=transition=${xfadeTypeFor(entry.type)}:duration=${seconds.toFixed(3)}:offset=0[v]`].join(";");
    await ffmpeg([...prevArgs, ...nextArgs, "-filter_complex", graph, "-map", "[v]", ...ENCODE_ARGS, out]);
    return;
  }
  const graph = [
    `${frozen}[frozen_full]`,
    "[frozen_full]split=2[frozen][frozen_ref]",
    bhead,
    `[2:v]${maskFor(seconds)}[mtex]`,
    // Texture mask vẽ cố định 1920×1080; `scale2ref` co mask theo đúng kích thước khung của cảnh (`frozen_ref` làm chuẩn).
    "[mtex][frozen_ref]scale2ref=w=iw:h=ih[mask][discard_ref]",
    "[discard_ref]nullsink",
    "[frozen][bhead][mask]maskedmerge[v]",
  ].join(";");
  await ffmpeg([...prevArgs, ...nextArgs, "-loop", "1", "-t", seconds.toFixed(3), "-i", texture, "-filter_complex", graph, "-map", "[v]", ...ENCODE_ARGS, out]);
}

/**
 * Mask mực/khói ĐỘNG: ngưỡng xám quét từ 255 (gần như không lộ gì của `next`) xuống 0 (lộ hết `next`) trong
 * `seconds` giây — chỗ texture sáng (đốm mực/khói đậm) lộ ra TRƯỚC, đúng cảm giác mực lan/khói toả, không phải
 * một mảng mờ tĩnh (lỗi review round 1 I2: mask không đổi theo thời gian).
 *
 * CẢ BA kênh (Y/Cb/Cr) PHẢI cùng một giá trị ngưỡng TẠI ĐÚNG VỊ TRÍ ĐIỂM ẢNH: round 2 bắt được bản trước
 * `cb=128:cr=128` (hằng số, "50% màu" bất kể ngưỡng luma); sửa bằng `lum(X,Y)` cho cả `cb`/`cr` nhưng round 3
 * bắt tiếp — `geq` KHÔNG tự co toạ độ giữa các plane khác kích cỡ (`lum(x,y)` đọc đúng toạ độ `(x,y)` TRÊN PLANE
 * LUMA, không quy đổi theo plane hiện tại): khi đang tính `cb`/`cr` (plane màu, half-res ở `yuv420p` 4:2:0),
 * `X`/`Y` chạy trên lưới NỬA kích thước khung — `lum(X,Y)` do đó chỉ đọc đúng góc trên-trái 1/4 ảnh texture rồi
 * kéo giãn ra cả khung, lệch hẳn khỏi hoạ tiết mực/khói thật ở kênh sáng. Phải nhân toạ độ lên `2*X,2*Y` khi đọc
 * từ `cb`/`cr` (yuv420p luôn subsample 2:1 cả chiều ngang lẫn dọc) để trỏ đúng điểm ảnh tương ứng trên plane luma.
 */
function maskFor(seconds: number): string {
  const thresholdAt = (x: string, y: string) => `if(gt(lum(${x},${y}),255-255*(T/${seconds.toFixed(3)})),255,0)`;
  return `format=yuv420p,geq=lum='${thresholdAt("X", "Y")}':cb='${thresholdAt("2*X", "2*Y")}':cr='${thresholdAt("2*X", "2*Y")}'`;
}

async function concatCopy(files: string[], out: string): Promise<void> {
  if (files.length === 1) {
    await ffmpeg(["-i", files[0], "-c", "copy", out]);
    return;
  }
  const listFile = `${out}.txt`;
  await writeFile(listFile, files.map((f) => `file '${f.replace(/\\/g, "/")}'`).join("\n"));
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", out]);
}

/**
 * Nối toàn bộ cảnh theo đúng chuyển cảnh Film Editor chọn. Mỗi cảnh chỉ bị ĐỌC/RE-ENCODE nhiều nhất 1 lần
 * (đoạn hoà của chuyển cảnh kế tiếp nếu có, cộng 1 lần cắt đầu nếu bản thân nó là cảnh ĐẾN của một chuyển cảnh)
 * — KHÔNG có "video đã ghép tới đây" nào bị re-encode lại từ đầu mỗi lần thêm chuyển cảnh (lỗi review round 1:
 * O(N·số chuyển cảnh), mất chất lượng tích luỹ). `cut` (không trong `plan`) không re-encode gì cả, dùng thẳng.
 */
// clean-scan-allow: tên `joinWithTransitions(files, plan, out)` do task-6-brief.md chốt verbatim (interface Task 6) — đổi tên phá hợp đồng.
export async function joinWithTransitions(sceneFiles: string[], plan: TransitionPlanEntry[], out: string): Promise<void> {
  if (!sceneFiles.length) throw new Error("joinWithTransitions: không có cảnh nào để ghép");
  const boundaryEntry = new Map(plan.map((entry) => [entry.index, entry]));
  const segments: string[] = [];
  for (let k = 0; k < sceneFiles.length; k++) {
    const entry = boundaryEntry.get(k);
    if (!entry) {
      segments.push(sceneFiles[k]);
      continue;
    }
    const blend = `${out}.blend${k}.mp4`;
    await renderTransitionBlend({ prev: sceneFiles[k - 1], next: sceneFiles[k], entry, out: blend });
    segments.push(blend);
    const body = `${out}.body${k}.mp4`;
    await ffmpeg(["-i", sceneFiles[k], "-ss", entry.seconds.toFixed(3), ...ENCODE_ARGS, body]);
    segments.push(body);
  }
  await concatCopy(segments, out);
}

/**
 * Đoạn nhạc theo EDL, đã gắn file bài hát theo mood (thay `musicPlan(shots)` khi đã có EDL). Nhãn `mood` dùng
 * CHÍNH `asHistoryMood` mà `pickHistoryTrack` dùng để chọn file — mood lạ (ngoài kho nhạc) rơi về cùng
 * `FALLBACK_MOOD` ở CẢ HAI chỗ, không bao giờ lệch nhãn với bài hát thật sự phát (lỗi review round 1).
 */
export function musicPlanFromEdl(edl: Edl, seconds: number): EdlMusicPlanSegment[] {
  return edl.music
    .filter((segment) => segment.to > segment.from && segment.from < seconds)
    .map((segment, i) => ({
      file: pickHistoryTrack(segment.mood, i),
      mood: asHistoryMood(segment.mood),
      start: segment.from,
      end: Math.min(segment.to, seconds),
      gain: segment.gain,
    }));
}

/** SFX theo EDL (thay `drumBeats`/`shoutBeats` suy từ shot khi đã có EDL) — EDL đã kẹp biên kênh, dùng thẳng. */
export function sfxEventsFromEdl(edl: Edl): Edl["sfx"] {
  return edl.sfx;
}

/** Mỗi cảnh mở đầu dài bằng nhau, chia đều `coldOpen.seconds`, không vượt `COLD_OPEN_SHOT_MAX` (nhịp trailer). */
function splitColdOpenSeconds(totalSeconds: number, count: number): number {
  return Math.min(COLD_OPEN_SHOT_MAX, totalSeconds / count);
}

/**
 * Cảnh mở đầu trailer theo EDL (thay `coldOpenShots(shots)` khi đã có EDL): chọn đúng các shot Film Editor
 * nêu trong `coldOpen.shotIds` (đã kẹp biên — chỉ còn id khớp `shots`, không trùng), cắt mỗi cảnh còn
 * `coldOpen.seconds / số cảnh` giây và nối liền nhau từ giây 0, giữ đúng thứ tự Film Editor gửi (nhịp trailer).
 */
export function coldOpenFromEdl(edl: Edl, shots: Shot[]): Shot[] {
  const byId = new Map(shots.map((shot, i) => [shotIdOf(i), shot]));
  const chosen = edl.coldOpen.shotIds.map((id) => byId.get(id)).filter((shot): shot is Shot => Boolean(shot));
  if (!chosen.length) return [];
  const each = splitColdOpenSeconds(edl.coldOpen.seconds, chosen.length);
  return chosen.map((shot, i) => ({ ...shot, start: i * each, end: (i + 1) * each }));
}

/** SFX một `type` của EDL (hai loại `historyAudioArgs` tổng hợp được bằng ffmpeg hôm nay là `drum`/`shout`) — gắn đúng mốc `at`. */
export function beatsOfEdl(edl: Edl, type: Edl["sfx"][number]["type"]): number[] {
  return sfxEventsFromEdl(edl)
    .filter((event) => event.type === type)
    .map((event) => event.at);
}

/** "EDL N shot: M chuyển cảnh mực/khói/đen, K đoạn nhạc, cold open T s" — vai film-editor ghi vào crew_jobs. */
function filmEditorSummary(edl: Edl): string {
  const transitionCount = edl.shots.filter((shot, i) => i > 0 && shot.transitionIn.type !== "cut").length;
  return `EDL ${edl.shots.length} shot: ${transitionCount} chuyển cảnh mực/khói/đen, ${edl.music.length} đoạn nhạc, cold open ${edl.coldOpen.seconds.toFixed(0)} s`;
}

/** Đầu vào của `runHistoryFilmEditor`: cảnh đạo diễn + mốc phụ đề để Film Editor đọc cửa sổ ~10 phút (spec §7.1). */
export type RunHistoryFilmEditorInput = { shots: Shot[]; cues: Cue[]; seconds: number; dir: string; recorder: CrewRecorder; ctx: CrewJobCtx };

/** EDL thật dùng để dựng + `baseline` (`defaultEdl` của CÙNG shots) — bên gọi so `edl` với `baseline` để biết
 * chỗ nào Film Editor THỰC SỰ đổi khác mặc định (`styleOverrideFor`), không áp camera/grade "mới" lên thẻ/bản
 * đồ khi chưa có đổi gì thật (xem `scene-grade.ts`). `directorShots`: cùng `id`/`start`/`end` Film Editor đã
 * dùng để sinh EDL — vòng sửa (Task 11) cần lại để vá EDL/định vị shot theo lỗi QC, tránh tính `shotIdOf` lần
 * thứ hai và lệch với bản Film Editor thực sự đã thấy. */
export type HistoryFilmEditorResult = { edl: Edl; baseline: Edl; directorShots: DirectorShot[] };

/**
 * Chạy Film Editor (Task 5) cho video lịch sử: chia `shots` thành `DirectorShot[]` (id ổn định theo thứ tự
 * đạo diễn — `shotIdOf`), xin EDL rồi lưu `.render/history-<id>/edl.json` + `crew_jobs.output` (vai `film-editor`).
 * KHÔNG BAO GIỜ làm hỏng video: mọi lỗi (quota AI, `loadCrewOverrides`, ghi file, ghi `crew_jobs`…) chỉ
 * `console.warn` + `job.fail` (cảnh báo) rồi lùi về `defaultEdl` — review round 1 bắt được bản cũ `throw e`
 * lại, làm cả video sập vì một lỗi hạ tầng không liên quan tới AI quota.
 */
export async function runHistoryFilmEditor({ shots, cues, seconds, dir, recorder, ctx }: RunHistoryFilmEditorInput): Promise<HistoryFilmEditorResult> {
  const directorShots: DirectorShot[] = shots.map((shot, i) => ({
    id: shotIdOf(i),
    start: shot.start,
    end: shot.end,
    kind: shot.kind,
    camera: shot.camera,
    sfx: shot.sfx,
    battles: shot.battles,
    route: shot.route,
    places: shot.places,
  }));
  const baseline = defaultEdl(directorShots, "lich-su");
  const filmEditorJob = await recorder.start("film-editor", ctx);
  try {
    const edited = await runFilmEditor({ shots: directorShots, cues, channel: "lich-su", seconds, lessons: "", provider: textProvider() });
    await writeFile(path.join(dir, "edl.json"), JSON.stringify(edited.edl, null, 2));
    // `directorShots` (giây bắt đầu/kết thúc của Director) gắn kèm `output` để Analyst (spec §9) đọc lại được
    // SAU KHI render xong — `DirectorShot[]` chỉ sống trong bộ nhớ lúc render, không lưu ở đâu khác.
    await filmEditorJob.done({ summary: filmEditorSummary(edited.edl), output: { ...edited.edl, directorShots: storedDirectorShots(directorShots, cues) }, model: edited.model });
    return { edl: edited.edl, baseline, directorShots };
  } catch (e) {
    console.warn(`⚠ Film Editor lỗi, dùng dựng mặc định: ${e instanceof Error ? e.message : e}`);
    await filmEditorJob.fail(e);
    return { edl: baseline, baseline, directorShots };
  }
}
