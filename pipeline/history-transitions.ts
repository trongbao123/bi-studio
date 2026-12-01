// Film Editor (Task 5) chỉ QUYẾT ĐỊNH EDL — file này THỰC THI: máy quay/màu theo từng cảnh, nối cảnh bằng
// đúng kiểu chuyển cảnh Film Editor chọn (mực/khói dùng texture `pipeline/assets/transitions/*.png`, đen/mờ
// dùng `xfade`), và quy EDL (nhạc/sfx/mở đầu) về đúng hình dạng mà `history-audio.ts`/`history-coldopen.ts`
// đã dùng hôm nay — hành vi không-AI (`defaultEdl`) phải ra ĐÚNG video như trước khi có EDL.
import path from "node:path";
import { writeFile } from "node:fs/promises";
import { textProvider } from "@/lib/ai";
import type { Grade, TransitionType } from "@/lib/crew/channel-style";
import { shotIdOf, type DirectorShot, type Edl, type EdlShot } from "@/lib/crew/edl";
import { COLD_OPEN_SHOT_MAX } from "@/lib/crew/history-defaults";
import type { Shot } from "@/lib/story/storyboard";
import type { CrewJobCtx, CrewRecorder } from "./crew";
import { runFilmEditor } from "./crew/film-editor";
import { duration, ffmpeg } from "./ffmpeg";
import { pickHistoryTrack, type EdlMusicPlanSegment, type MusicMood } from "./history-audio";
import type { Cue } from "./text";

const SEPIA_WARM = "colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131,eq=contrast=1.08:brightness=-0.03";
const SEPIA_COLD = "colorchannelmixer=.393:.669:.289:0:.349:.586:.268:0:.372:.434:.231,eq=contrast=1.05:brightness=-0.02:saturation=0.9";
const GRADE_NIGHT = "eq=contrast=1.1:brightness=-0.12:saturation=0.75,colorbalance=rs=-0.05:gs=0.02:bs=0.08";
const GRADE_FIRE = "eq=contrast=1.1:brightness=0.0:saturation=1.15,colorbalance=rs=0.12:gs=0.02:bs=-0.08";

/** Tông màu mỗi `Grade` — `sepia_warm` giữ ĐÚNG chuỗi SEPIA hiện tại (chủ kênh: lịch sử phải trầm). `neutral` = không áp màu (chuỗi rỗng, bên gọi tự bỏ qua). */
const GRADE_FILTERS: Record<Grade, string> = {
  sepia_warm: SEPIA_WARM,
  sepia_cold: SEPIA_COLD,
  night: GRADE_NIGHT,
  fire: GRADE_FIRE,
  neutral: "",
};

/** Chuỗi filter ffmpeg của một tông màu; `neutral` trả chuỗi rỗng — bên gọi lọc bỏ trước khi `join(",")`. */
export function gradeFilter(grade: Grade): string {
  return GRADE_FILTERS[grade];
}

const CAMERA_HOLD_ZOOM = "1.02";

/** `x`/`y` giữ ảnh ở giữa khung khi máy quay chỉ đứng yên hoặc chỉ đẩy (không lia ngang/dọc). */
const CENTER_X = "x='(iw-iw/zoom)/2'";
const CENTER_Y = "y='(ih-ih/zoom)/2'";

/** `z` đổi dần từ `from` → `to` trong `frames` khung; hai giá trị bằng nhau thì giữ hằng số (tránh biểu thức vô ích). */
function zoomExpr(from: number, to: number, frames: number): string {
  return from === to ? String(to) : `'${from}+${(to - from).toFixed(4)}*on/${frames}'`;
}

/** Khung/giây hình dựng cảnh lịch sử — khớp `ART_FPS`/`MAP_FPS`/`CARD_FPS` (đều 25) để một cảnh ghép camera không lệch khung so với renderer. */
const RENDER_FPS = 25;

/**
 * Chuỗi `zoompan` máy quay của một cảnh, theo đường máy quay Film Editor chọn (`EdlShot.camera`).
 * `hold` giữ ĐÚNG hằng số `z=1.02` của renderer hiện tại (không đọc `zoomFrom`/`zoomTo` — máy quay đứng yên
 * không có khái niệm đẩy/lia); các đường khác đổi `z`/`x`/`y` theo `zoomFrom`→`zoomTo` Film Editor đã kẹp biên kênh.
 */
export function cameraFilter(camera: EdlShot["camera"], frames: number, w: number, h: number): string {
  const common = `d=${frames}:s=${w}x${h}:fps=${RENDER_FPS}`;
  if (camera.move === "hold") return `zoompan=z=${CAMERA_HOLD_ZOOM}:${CENTER_X}:${CENTER_Y}:${common}`;
  const zoom = zoomExpr(camera.zoomFrom, camera.zoomTo, frames);
  if (camera.move === "push_in" || camera.move === "pull_out") return `zoompan=z=${zoom}:${CENTER_X}:${CENTER_Y}:${common}`;
  if (camera.move === "pan_left") return `zoompan=z=${zoom}:x='(iw-iw/zoom)*(1-on/${frames})':${CENTER_Y}:${common}`;
  if (camera.move === "pan_right") return `zoompan=z=${zoom}:x='(iw-iw/zoom)*on/${frames}':${CENTER_Y}:${common}`;
  // tilt_up: lia dọc từ đáy lên đỉnh khung.
  return `zoompan=z=${zoom}:${CENTER_X}:y='(ih-ih/zoom)*(1-on/${frames})':${common}`;
}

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

/** Đầu vào ghép một cặp cảnh (xfade hoặc texture) tại một điểm chuyển cảnh của `plan`. */
type JoinPairInput = { prev: string; next: string; entry: TransitionPlanEntry; out: string };

/**
 * Ghép một cặp cảnh bằng `xfade` (đen/mờ/crossfade): PHẢI giữ nguyên tổng thời lượng vì giọng đọc đã cố định
 * theo mốc giây tuyệt đối — kéo đuôi cảnh trước dài thêm `seconds` bằng khung hình cuối lặp lại (`tpad
 * stop_mode=clone`) rồi mới chồng chéo, nên `xfade` "nuốt" đúng phần vừa kéo thêm, tổng độ dài không đổi.
 */
async function joinXfadePair({ prev, next, entry, out }: JoinPairInput): Promise<void> {
  const prevSeconds = await duration(prev);
  const graph = [
    `[0:v]tpad=stop_mode=clone:stop_duration=${entry.seconds}[a]`,
    `[a][1:v]xfade=transition=${xfadeTypeFor(entry.type)}:duration=${entry.seconds}:offset=${prevSeconds.toFixed(3)}[v]`,
  ].join(";");
  await ffmpeg(["-i", prev, "-i", next, "-filter_complex", graph, "-map", "[v]", ...ENCODE_ARGS, out]);
}

/**
 * Ghép một cặp cảnh bằng texture mực/khói: cảnh trước chạy hết, rồi khung cuối của nó (lặp lại `seconds` giây
 * bằng `tpad`) hoà dần vào đầu cảnh sau theo đúng hình texture (`maskedmerge`), cảnh sau tiếp tục từ `seconds`.
 * Nối 3 đoạn (nguyên cảnh trước + đoạn hoà + phần còn lại cảnh sau) nên tổng độ dài = cảnh trước + cảnh sau
 * (đoạn hoà không cộng thêm, chỉ thay chỗ đã kéo dài bằng `tpad`) — khớp yêu cầu không đổi tổng giọng đọc.
 */
async function joinTexturePair({ prev, next, entry, out, texture }: JoinPairInput & { texture: string }): Promise<void> {
  const prevSeconds = await duration(prev);
  const seconds = entry.seconds;
  const graph = [
    "[0:v]split=2[full][topad]",
    `[topad]tpad=stop_mode=clone:stop_duration=${seconds},trim=start=${prevSeconds.toFixed(3)}:end=${(prevSeconds + seconds).toFixed(3)},setpts=PTS-STARTPTS[frozen_full]`,
    "[frozen_full]split=2[frozen][frozen_ref]",
    "[1:v]split=2[bhead_src][btail_src]",
    `[bhead_src]trim=start=0:end=${seconds.toFixed(3)},setpts=PTS-STARTPTS[bhead]`,
    `[btail_src]trim=start=${seconds.toFixed(3)},setpts=PTS-STARTPTS[btail]`,
    // Texture mask vẽ cố định ở TRANSITION_W/H nên clip đích có độ phân giải khác vẫn khớp — `scale2ref` co mask theo đúng kích thước khung của cảnh (`frozen_ref` làm chuẩn), không ép khung về 1920x1080.
    "[2:v]format=gray[mtex]",
    "[mtex][frozen_ref]scale2ref=w=iw:h=ih[mask][discard_ref]",
    "[discard_ref]nullsink",
    "[frozen][bhead][mask]maskedmerge[blend]",
    "[full][blend][btail]concat=n=3:v=1:a=0[v]",
  ].join(";");
  await ffmpeg(["-i", prev, "-i", next, "-loop", "1", "-t", seconds.toFixed(3), "-i", texture, "-filter_complex", graph, "-map", "[v]", ...ENCODE_ARGS, out]);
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

/** Cắt `sceneFiles` thành các đoạn cắt-thẳng liên tiếp — mỗi đoạn nối `-c copy`, ranh giới đoạn là chỗ có chuyển cảnh. */
function splitIntoRuns(sceneFiles: string[], plan: TransitionPlanEntry[]): string[][] {
  const breakpoints = new Set(plan.map((entry) => entry.index));
  const runs: string[][] = [];
  let current: string[] = [];
  sceneFiles.forEach((file, i) => {
    if (breakpoints.has(i)) {
      runs.push(current);
      current = [];
    }
    current.push(file);
  });
  if (current.length) runs.push(current);
  return runs;
}

/**
 * Nối toàn bộ cảnh theo đúng chuyển cảnh Film Editor chọn: đoạn `cut` nối `concat -c copy` (nhanh, không
 * tốn công), còn lại render lại đúng cặp đuôi/đầu theo kiểu chuyển cảnh (`xfade` cho đen/mờ, `maskedmerge`
 * + texture cho mực/khói) — tổng thời lượng SAU khi ghép giữ nguyên tổng thời lượng các cảnh gốc.
 */
// clean-scan-allow: tên `joinWithTransitions(files, plan, out)` do task-6-brief.md chốt verbatim (interface Task 6) — đổi tên phá hợp đồng.
export async function joinWithTransitions(sceneFiles: string[], plan: TransitionPlanEntry[], out: string): Promise<void> {
  const runs = splitIntoRuns(sceneFiles, plan);
  // `runs.length - 1` ranh giới cần ghép bằng chuyển cảnh, đúng bằng số phần tử của `plan` (mỗi ranh giới một entry).
  const transitions = [...plan].sort((a, b) => a.index - b.index);
  const firstRun = runs[0];
  let accumulatedFile = firstRun.length > 1 ? `${out}.run0.mp4` : firstRun[0];
  if (firstRun.length > 1) await concatCopy(firstRun, accumulatedFile);

  for (let i = 1; i < runs.length; i++) {
    const run = runs[i];
    const runFile = run.length > 1 ? `${out}.run${i}.mp4` : run[0];
    if (run.length > 1) await concatCopy(run, runFile);
    const entry = transitions[i - 1];
    const nextAccumulated = i === runs.length - 1 ? out : `${out}.acc${i}.mp4`;
    const texture = TEXTURE_FOR[entry.type];
    const pairInput: JoinPairInput = { prev: accumulatedFile, next: runFile, entry, out: nextAccumulated };
    if (texture) await joinTexturePair({ ...pairInput, texture });
    else await joinXfadePair(pairInput);
    accumulatedFile = nextAccumulated;
  }
  if (runs.length === 1 && accumulatedFile !== out) await ffmpeg(["-i", accumulatedFile, "-c", "copy", out]);
}

/** Đoạn nhạc theo EDL, đã gắn file bài hát theo mood (thay `musicPlan(shots)` khi đã có EDL). */
export function musicPlanFromEdl(edl: Edl, seconds: number): EdlMusicPlanSegment[] {
  return edl.music
    .filter((segment) => segment.to > segment.from && segment.from < seconds)
    .map((segment, i) => ({
      file: pickHistoryTrack(segment.mood, i),
      mood: segment.mood as MusicMood,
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

/**
 * Chạy Film Editor (Task 5) cho video lịch sử: chia `shots` thành `DirectorShot[]` (id ổn định theo thứ tự
 * đạo diễn — `shotIdOf`), xin EDL rồi lưu `.render/history-<id>/edl.json` + `crew_jobs.output` (vai `film-editor`).
 * AI lỗi toàn bộ → `runFilmEditor` tự lùi `defaultEdl` (tái tạo đúng hành vi dựng cũ), KHÔNG ném — chỉ lỗi ghi
 * file/crew_jobs mới ném (lỗi đó là lỗi hạ tầng thật, không phải AI quota).
 */
export async function runHistoryFilmEditor({ shots, cues, seconds, dir, recorder, ctx }: RunHistoryFilmEditorInput): Promise<Edl> {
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
  const filmEditorJob = await recorder.start("film-editor", ctx);
  try {
    const edited = await runFilmEditor({ shots: directorShots, cues, channel: "lich-su", seconds, lessons: "", provider: textProvider() });
    await writeFile(path.join(dir, "edl.json"), JSON.stringify(edited.edl, null, 2));
    await filmEditorJob.done({ summary: filmEditorSummary(edited.edl), output: edited.edl, model: edited.model });
    return edited.edl;
  } catch (e) {
    await filmEditorJob.fail(e);
    throw e;
  }
}
