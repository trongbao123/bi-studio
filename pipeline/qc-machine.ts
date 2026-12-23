// QC máy gộp (§8.1 spec đoàn phim AI) — lớp chặn cứng chạy TRƯỚC QC AI (Gemini), không cần Gemini để biết lỗi kỹ
// thuật. Gộp `historyQc` cũ (thời lượng, khung đen, giấy phép ảnh) + `pipeline/qc.ts` (LUFS) + thêm mất tiếng,
// đứng hình, rè (true peak), lệch phụ đề. `historyQc` dùng lại các hàm thuần ở đây để giữ đúng lỗi cũ.
import type { QcIssue } from "@/lib/crew/qc-types";
import { duration, ffmpegLog, scanVideoFrames } from "./ffmpeg";
import { MOTION_SAMPLE_FILTER, repeatedMotionIntervals } from "./qc-repeated-motion";
import { QC } from "./qc";
import type { ArtImage } from "./scene-art";
import { parseIntegratedLufs } from "./still";
import type { Cue } from "./text";

/** Lệch quá ngần này giây so với giọng đọc là hỏng (hình hết trước tiếng hoặc ngược lại). */
export const DURATION_DRIFT_TOLERANCE_SECONDS = 2;

const BLACK_MIN_SECONDS = 0.6;
const BLACK_PIX_THRESHOLD = 0.1;
const FREEZE_NOISE_DB = -60;
const FREEZE_MIN_SECONDS = 2;
const STALL_MIN_SECONDS = 0.25;
const STUTTER_WINDOW_SECONDS = 2;
const STUTTER_MIN_STALLS = 3;
const SILENCE_NOISE_DB = -45;
const SILENCE_MIN_SECONDS_DEFAULT = 3;
const SUBTITLE_DRIFT_TOLERANCE_SECONDS = 0.5;
/** Vùng khung radio chỉ có nền: phải chân dung, dưới sóng âm và nút đăng ký, trên phụ đề (RADIO_LAYOUT/RADIO_WAVE). */
const RADIO_BACKGROUND_CROP = "crop=iw*0.6:ih*0.24:iw*0.39:ih*0.46";
/** Nền lặp clip tối đa 36 giây vẫn chuyển động; chỉ nền không đổi suốt ngần này mới là treo. */
const RADIO_FREEZE_MIN_SECONDS = 30;
const RADIO_BLACK_MIN_SECONDS = 10;
/** Chặt hơn ngưỡng cả khung để cảnh đêm tối không bị coi là khung đen. */
const RADIO_BLACK_PIX_THRESHOLD = 0.03;
const RADIO_SAMPLE_FPS = 2;
const RADIO_BACKGROUND_NOTE = "Nền radio: ";
/** Mốc giọng đọc và mốc canh (WhisperX) lệch quá xa thì không coi là cùng một dòng — khớp sai còn hại hơn không khớp. */
const SUBTITLE_MATCH_WINDOW_SECONDS = 1;
/** Cửa sổ nới rộng — thử lại khi cửa sổ hẹp khớp dưới nửa số dòng, để bắt được lệch HẰNG SỐ thật (vd khớp giọng đọc trôi nguyên khối) mà không vội kết luận "chưa đủ tin". */
const SUBTITLE_MATCH_WINDOW_WIDE_SECONDS = 5;
/** Khớp được ít hơn nửa số dòng (chia đoạn khác nhau, canh thiếu…) thì dữ liệu chưa đủ tin — bỏ qua, không báo lệch oan. */
const SUBTITLE_MIN_MATCH_RATIO = 0.5;
const MAJOR_PROBLEM_SCORE_PENALTY = 25;
const MINOR_PROBLEM_SCORE_PENALTY = 5;
const TECHNICAL_SCORE_FLOOR = 0;
const TECHNICAL_SCORE_CEILING = 100;

export type MachineQcProblemKind = "duration" | "black" | "freeze" | "stutter" | "repeated_motion" | "silence" | "clipping" | "loudness" | "subtitle_drift" | "license";
export type MachineQcProblem = { at?: number; kind: MachineQcProblemKind; note: string; issue?: QcIssue };
export type MachineQc = { pass: boolean; technicalScore: number; problems: MachineQcProblem[] };
export type MachineQcInput = { file: string; expectedSeconds: number; cues?: Cue[]; alignedCues?: Cue[]; images?: ArtImage[]; radio?: boolean };
/** Chỗ tiêm bộ chạy ffmpeg cho test (đọc log/độ dài giả, khỏi cần ffmpeg thật) — mặc định dùng `pipeline/ffmpeg.ts`. */
export type MachineQcDeps = { scanVideo?: typeof scanVideoFrames; measureDuration?: (file: string) => Promise<number>; runFfmpegLog?: (args: string[]) => Promise<string> };

/** Lỗi nhẹ (trừ ít điểm hơn) — âm lượng/phụ đề lệch vẫn xem được, khác với lỗi nặng (đứng hình, mất tiếng, rè, hết hạn giấy phép…). */
const MINOR_PROBLEM_KINDS = new Set<MachineQcProblemKind>(["loudness", "subtitle_drift"]);
/** `ebur128` không trả được true peak/LUFS (ví dụ file quá ngắn) không chắc là lỗi thật — luôn tính nhẹ dù `kind` gốc là gì. */
const UNMEASURED_NOTE_PREFIX = "Không đo được";

/** Lỗi nhẹ: thuộc `MINOR_PROBLEM_KINDS`, hoặc chỉ là "không đo được" (chưa chắc có lỗi) chứ không đo được giá trị thật. */
function isMinorProblem(problem: MachineQcProblem): boolean {
  return MINOR_PROBLEM_KINDS.has(problem.kind) || problem.note.startsWith(UNMEASURED_NOTE_PREFIX);
}

/** `technicalScore` = 100 − 25/lỗi nặng − 5/lỗi nhẹ, sàn 0. */
export function technicalScoreOf(problems: MachineQcProblem[]): number {
  const minorCount = problems.filter(isMinorProblem).length;
  const majorCount = problems.length - minorCount;
  const score = TECHNICAL_SCORE_CEILING - MAJOR_PROBLEM_SCORE_PENALTY * majorCount - MINOR_PROBLEM_SCORE_PENALTY * minorCount;
  return Math.max(TECHNICAL_SCORE_FLOOR, score);
}

/** Video lệch thời lượng quá `toleranceSeconds` so với giọng đọc — dùng chung cho `historyQc` cũ và `machineQc`. */
export function durationDriftProblem(measured: number, expectedSeconds: number, toleranceSeconds = DURATION_DRIFT_TOLERANCE_SECONDS): MachineQcProblem | null {
  const drift = Math.abs(measured - expectedSeconds);
  if (drift <= toleranceSeconds) return null;
  return { kind: "duration", note: `Độ dài video ${measured.toFixed(1)} giây lệch ${drift.toFixed(1)} giây so với giọng đọc ${expectedSeconds.toFixed(1)} giây` };
}

/** Video có khoảng đen (log `blackdetect`) — dùng chung cho `historyQc` cũ và `machineQc`. */
export function blackoutProblem(blackLog: string): MachineQcProblem | null {
  const starts = blackLog.match(/black_start:[\d.]+/g);
  if (!starts) return null;
  return { at: Number(starts[0].split(":")[1]), kind: "black", note: `Video có khoảng đen: ${starts.join(", ")}` };
}

/** Ảnh tư liệu (không phải minh họa AI) thiếu giấy phép hoặc đường dẫn ghi công — dùng chung cho `historyQc` cũ và `machineQc`. */
export function imageLicenseProblems(images: ArtImage[]): MachineQcProblem[] {
  return images
    .filter((image) => !image.synthetic && (!image.license || !image.url))
    .map((image) => ({ kind: "license" as const, note: `Ảnh "${image.title}" thiếu giấy phép hoặc đường dẫn để ghi công` }));
}

/**
 * Đọc log `freezedetect` thành các đoạn đứng hình. Đoạn còn mở khi hết log (chưa có `freeze_duration` đóng lại,
 * vì video kết thúc giữa lúc đứng hình) được đóng lại bằng `totalSeconds` (độ dài đo được) — báo, không bỏ.
 */
export function parseFreeze(log: string, totalSeconds?: number): { at: number; duration: number }[] {
  const freezes: { at: number; duration: number }[] = [];
  let openAt: number | null = null;
  for (const m of log.matchAll(/freeze_(start|duration):\s*([\d.]+)/g)) {
    if (m[1] === "start") openAt = Number(m[2]);
    else if (openAt != null) {
      freezes.push({ at: openAt, duration: Number(m[2]) });
      openAt = null;
    }
  }
  if (openAt != null && totalSeconds != null) freezes.push({ at: openAt, duration: Math.max(0, totalSeconds - openAt) });
  return freezes;
}

type TimedDefect = { at: number; until: number; note: string; kind: "black" | "stutter" | "repeated_motion" | "freeze" | "silence" };

const REPAIR_SUGGESTIONS: Record<TimedDefect["kind"], string> = {
  black: "Thay khung đen bằng cảnh đúng nội dung và kiểm tra điểm nối.",
  freeze: "Thay hoặc dựng lại đoạn hình đứng và kiểm tra chuyển động ở hai đầu cảnh.",
  repeated_motion: "Bỏ đoạn chuyển động phát lặp hoặc thay bằng góc quay tiếp nối hành động.",
  stutter: "Kiểm tra cadence của clip nguồn, dựng lại chuyển động và điểm nối bị khựng.",
  silence: "Kiểm tra track lời và khôi phục âm thanh tại khoảng mất tiếng.",
};

function timedProblem(defect: TimedDefect): MachineQcProblem {
  const { at, until, kind, note } = defect;
  const issue: QcIssue = { at, until, note, criterion: "technical", severity: "major", suggestion: REPAIR_SUGGESTIONS[kind] };
  return { kind, at, note, issue };
}

function blackoutIntervals(log: string): MachineQcProblem[] {
  return Array.from(log.matchAll(/black_start:([\d.]+)\s+black_end:([\d.]+)/g), match => {
    const at = Number(match[1]);
    const until = Number(match[2]);
    return timedProblem({ at, until, kind: "black", note: `Khung đen từ giây ${at} đến ${until}` });
  });
}

function motionProblems(freezes: ReturnType<typeof parseFreeze>): MachineQcProblem[] {
  const defects: TimedDefect[] = [];
  const recent: typeof freezes = [];
  let cluster: TimedDefect | undefined;
  for (const freeze of freezes) {
    const until = freeze.at + freeze.duration;
    if (freeze.duration >= FREEZE_MIN_SECONDS) {
      defects.push({ at: freeze.at, until, kind: "freeze", note: `Hình đứng im ${freeze.duration.toFixed(1)} giây ở giây ${freeze.at.toFixed(2)}` });
      recent.length = 0;
      cluster = undefined;
      continue;
    }
    while (recent.length && until - recent[0].at > STUTTER_WINDOW_SECONDS) recent.shift();
    recent.push(freeze);
    if (recent.length < STUTTER_MIN_STALLS) continue;
    if (cluster && recent[0].at <= cluster.until) {
      cluster.until = until;
    } else {
      cluster = { at: recent[0].at, until, kind: "stutter", note: "Nhiều lần khựng hình liên tiếp trong đoạn chuyển động" };
      defects.push(cluster);
    }
  }
  return defects.map(timedProblem);
}

/**
 * Đọc log `silencedetect` thành các đoạn mất tiếng dài hơn hoặc bằng `minSeconds`. Ghép tuần tự `silence_start` với
 * `silence_end`/`silence_duration` đi ngay sau (không zip theo chỉ số — tránh lệch khi 1 đoạn đang mở lúc hết log).
 * Đoạn còn mở khi hết log được đóng lại bằng `totalSeconds` — báo, không bỏ.
 */
export function parseSilence(log: string, minSeconds = SILENCE_MIN_SECONDS_DEFAULT, totalSeconds?: number): { at: number; duration: number }[] {
  const silences: { at: number; duration: number }[] = [];
  let openAt: number | null = null;
  for (const m of log.matchAll(/silence_(start|end):\s*([\d.]+)(?:\s*\|\s*silence_duration:\s*([\d.]+))?/g)) {
    if (m[1] === "start") openAt = Number(m[2]);
    else if (openAt != null) {
      silences.push({ at: openAt, duration: m[3] != null ? Number(m[3]) : Math.max(0, Number(m[2]) - openAt) });
      openAt = null;
    }
  }
  if (openAt != null && totalSeconds != null) silences.push({ at: openAt, duration: Math.max(0, totalSeconds - openAt) });
  return silences.filter((segment) => segment.duration >= minSeconds);
}

/** Đỉnh âm thực (dBTP) từ mục "True peak:" của bản tóm tắt `ebur128=peak=true` (bám đúng heading, không bắt nhầm `Peak:` ở mục khác); không đo được thì null. Nhãn đơn vị đổi theo bản ffmpeg (`dBTP` hoặc `dBFS`), chấp cả hai. */
export function parseTruePeak(log: string): number | null {
  const sections = log.split(/True peak:/);
  if (sections.length < 2) return null;
  const match = sections.at(-1)?.match(/Peak:\s*(-?[\d.]+)\s*dB(?:TP|FS)/);
  return match ? Number(match[1]) : null;
}

function matchedSubtitleDrifts(cues: Cue[], alignedCues: Cue[], windowSeconds: number): number[] {
  const drifts: number[] = [];
  let alignedIndex = 0;
  for (const cue of cues) {
    while (alignedIndex < alignedCues.length && alignedCues[alignedIndex].start < cue.start - windowSeconds) alignedIndex++;
    let bestIndex = -1;
    let bestDrift = Infinity;
    for (let i = alignedIndex; i < alignedCues.length && alignedCues[i].start <= cue.start + windowSeconds; i++) {
      const drift = Math.abs(cue.start - alignedCues[i].start);
      if (drift < bestDrift) {
        bestDrift = drift;
        bestIndex = i;
      }
    }
    if (bestIndex >= 0) {
      drifts.push(bestDrift);
      alignedIndex = bestIndex + 1;
    }
  }
  return drifts;
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Phụ đề lệch so với mốc canh giọng đọc (WhisperX): khớp 1-1 theo thời gian (`matchedSubtitleDrifts`, không
 * theo chỉ số và không 1 mốc canh dùng cho nhiều dòng — tránh lệch giả khi 2 bên tách câu khác nhau), cửa sổ
 * hẹp `SUBTITLE_MATCH_WINDOW_SECONDS` trước. Khớp dưới nửa số dòng ở cửa sổ hẹp (lệch HẰNG SỐ thật trên cả
 * video — mọi dòng cùng trôi quá xa cửa sổ hẹp) → thử lại với cửa sổ rộng `SUBTITLE_MATCH_WINDOW_WIDE_SECONDS`;
 * vẫn dưới nửa thì dữ liệu chưa đủ tin, bỏ qua. Trung vị lệch của các dòng khớp được vượt
 * `SUBTITLE_DRIFT_TOLERANCE_SECONDS` mới báo.
 */
export function subtitleDriftProblem(cues?: Cue[], alignedCues?: Cue[]): MachineQcProblem | null {
  if (!cues?.length || !alignedCues?.length) return null;
  const minMatched = cues.length * SUBTITLE_MIN_MATCH_RATIO;
  const narrow = matchedSubtitleDrifts(cues, alignedCues, SUBTITLE_MATCH_WINDOW_SECONDS);
  const drifts = narrow.length >= minMatched ? narrow : matchedSubtitleDrifts(cues, alignedCues, SUBTITLE_MATCH_WINDOW_WIDE_SECONDS);
  if (drifts.length < minMatched) return null;
  const medianDrift = medianOf(drifts);
  if (medianDrift <= SUBTITLE_DRIFT_TOLERANCE_SECONDS) return null;
  return { kind: "subtitle_drift", note: `Phụ đề lệch trung vị ${medianDrift.toFixed(2)} giây so với mốc giọng đọc (khớp ${drifts.length}/${cues.length} dòng)` };
}

interface RadioBackgroundScan {
  file: string;
  totalSeconds: number;
  runFfmpegLog: (args: string[]) => Promise<string>;
}

function asRadioBackground(problem: MachineQcProblem): MachineQcProblem {
  const note = `${RADIO_BACKGROUND_NOTE}${problem.note}`;
  const issue = problem.issue && { ...problem.issue, note };

  return { ...problem, note, issue };
}

async function radioBackgroundProblems({ file, totalSeconds, runFfmpegLog }: RadioBackgroundScan): Promise<MachineQcProblem[]> {
  const black = `blackdetect=d=${RADIO_BLACK_MIN_SECONDS}:pix_th=${RADIO_BLACK_PIX_THRESHOLD}`;
  const freeze = `freezedetect=n=${FREEZE_NOISE_DB}dB:d=${RADIO_FREEZE_MIN_SECONDS}`;
  const filter = `fps=${RADIO_SAMPLE_FPS},${RADIO_BACKGROUND_CROP},${black},${freeze}`;
  const log = await runFfmpegLog(["-xerror", "-i", file, "-map", "0:v:0", "-an", "-vf", filter, "-f", "null", "-"]);
  const stalls = motionProblems(parseFreeze(log, totalSeconds));
  const measured = [...blackoutIntervals(log), ...stalls];

  return measured.map(asRadioBackground);
}

/** QC máy gộp (§8.1): đo file thật bằng ffmpeg rồi chấm theo mọi tiêu chí kỹ thuật, trả danh sách lỗi + điểm kỹ thuật. */
export async function machineQc({ file, expectedSeconds, cues, alignedCues, images, radio }: MachineQcInput, deps: MachineQcDeps = {}): Promise<MachineQc> {
  const measureDuration = deps.measureDuration ?? duration;
  const runFfmpegLog = deps.runFfmpegLog ?? ((args: string[]) => ffmpegLog(args, { requireSuccess: true }));

  const measured = await measureDuration(file);
  const problems: MachineQcProblem[] = [];

  const lengthProblem = durationDriftProblem(measured, expectedSeconds);
  if (lengthProblem) problems.push(lengthProblem);

  const scanVideo = deps.scanVideo ?? scanVideoFrames;
  const { log: videoLog, frames } = await scanVideo([
    "-xerror", "-i", file, "-map", "0:v:0", "-an",
    "-vf", `blackdetect=d=${BLACK_MIN_SECONDS}:pix_th=${BLACK_PIX_THRESHOLD},freezedetect=n=${FREEZE_NOISE_DB}dB:d=${STALL_MIN_SECONDS},${MOTION_SAMPLE_FILTER}`,
    "-f", "rawvideo", "-",
  ]);
  problems.push(...blackoutIntervals(videoLog), ...motionProblems(parseFreeze(videoLog, measured)));

  for (const repeat of repeatedMotionIntervals(frames)) {
    problems.push(timedProblem({ ...repeat, kind: "repeated_motion", note: "Đoạn chuyển động lặp lại chuỗi khung hình vừa phát" }));
  }

  if (radio) {
    const background = await radioBackgroundProblems({ file, totalSeconds: measured, runFfmpegLog });
    problems.push(...background);
  }

  const audioLog = await runFfmpegLog([
    "-xerror", "-i", file, "-map", "0:a:0", "-vn",
    "-af", `silencedetect=n=${SILENCE_NOISE_DB}dB:d=${SILENCE_MIN_SECONDS_DEFAULT},ebur128=peak=true:framelog=quiet`,
    "-f", "null", "-",
  ]);
  for (const silence of parseSilence(audioLog, SILENCE_MIN_SECONDS_DEFAULT, measured))
    problems.push(timedProblem({ at: silence.at, until: silence.at + silence.duration, kind: "silence", note: `Mất tiếng ${silence.duration.toFixed(1)} giây ở giây ${Math.round(silence.at)}` }));

  const truePeak = parseTruePeak(audioLog);
  if (truePeak != null && truePeak > QC.truePeakDbtp)
    problems.push({ kind: "clipping", note: `Đỉnh âm ${truePeak.toFixed(1)} dBTP vượt ngưỡng ${QC.truePeakDbtp} dBTP — rè` });
  if (truePeak == null) problems.push({ kind: "clipping", note: `${UNMEASURED_NOTE_PREFIX} đỉnh âm thực (ebur128 không trả true peak)` });

  const lufs = parseIntegratedLufs(audioLog);
  if (lufs != null && (lufs < QC.lufs[0] || lufs > QC.lufs[1]))
    problems.push({ kind: "loudness", note: `Âm lượng ${lufs.toFixed(1)} LUFS ngoài [${QC.lufs[0]}, ${QC.lufs[1]}]` });
  if (lufs == null) problems.push({ kind: "loudness", note: `${UNMEASURED_NOTE_PREFIX} LUFS (ebur128 không trả độ to tích hợp)` });

  const driftProblem = subtitleDriftProblem(cues, alignedCues);
  if (driftProblem) problems.push(driftProblem);

  problems.push(...imageLicenseProblems(images ?? []));

  return { pass: problems.length === 0, technicalScore: technicalScoreOf(problems), problems };
}
