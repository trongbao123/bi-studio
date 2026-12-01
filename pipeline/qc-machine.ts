// QC máy gộp (§8.1 spec đoàn phim AI) — lớp chặn cứng chạy TRƯỚC QC AI (Gemini), không cần Gemini để biết lỗi kỹ
// thuật. Gộp `historyQc` cũ (thời lượng, khung đen, giấy phép ảnh) + `pipeline/qc.ts` (nhịp cắt, LUFS) + thêm mất
// tiếng, đứng hình, rè (true peak), lệch phụ đề. `historyQc` dùng lại các hàm thuần ở đây để giữ đúng lỗi cũ.
import { duration, ffmpegLog } from "./ffmpeg";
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
const SILENCE_NOISE_DB = -45;
const SILENCE_MIN_SECONDS_DEFAULT = 3;
const SUBTITLE_DRIFT_TOLERANCE_SECONDS = 0.5;
const MAJOR_PROBLEM_SCORE_PENALTY = 25;
const MINOR_PROBLEM_SCORE_PENALTY = 5;
const TECHNICAL_SCORE_FLOOR = 0;
const TECHNICAL_SCORE_CEILING = 100;

export type MachineQcProblemKind = "duration" | "black" | "freeze" | "silence" | "clipping" | "loudness" | "subtitle_drift" | "license";
export type MachineQcProblem = { at?: number; kind: MachineQcProblemKind; note: string };
export type MachineQc = { pass: boolean; technicalScore: number; problems: MachineQcProblem[] };
export type MachineQcInput = { file: string; expectedSeconds: number; cues?: Cue[]; alignedCues?: Cue[]; images?: ArtImage[] };

/** Lỗi nhẹ (trừ ít điểm hơn) — âm lượng/phụ đề lệch vẫn xem được, khác với lỗi nặng (đứng hình, mất tiếng, rè, hết hạn giấy phép…). */
const MINOR_PROBLEM_KINDS = new Set<MachineQcProblemKind>(["loudness", "subtitle_drift"]);

/** `technicalScore` = 100 − 25/lỗi nặng − 5/lỗi nhẹ, sàn 0. */
function technicalScoreOf(problems: MachineQcProblem[]): number {
  const minorCount = problems.filter((problem) => MINOR_PROBLEM_KINDS.has(problem.kind)).length;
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

/** Đọc log `freezedetect` thành các đoạn đứng hình đã đóng (có cả `freeze_start` và `freeze_duration`); đoạn còn mở khi hết log bị bỏ qua vì không có mốc kết thúc để tính. */
export function parseFreeze(log: string): { at: number; duration: number }[] {
  const freezes: { at: number; duration: number }[] = [];
  let openAt: number | null = null;
  for (const m of log.matchAll(/freeze_(start|duration):\s*([\d.]+)/g)) {
    if (m[1] === "start") openAt = Number(m[2]);
    else if (openAt != null) {
      freezes.push({ at: openAt, duration: Number(m[2]) });
      openAt = null;
    }
  }
  return freezes;
}

/** Đọc log `silencedetect` thành các đoạn mất tiếng dài hơn hoặc bằng `minSeconds`. */
export function parseSilence(log: string, minSeconds = SILENCE_MIN_SECONDS_DEFAULT): { at: number; duration: number }[] {
  const starts = [...log.matchAll(/silence_start:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  const durations = [...log.matchAll(/silence_duration:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  return starts.map((at, i) => ({ at, duration: durations[i] ?? 0 })).filter((segment) => segment.duration >= minSeconds);
}

/** Đỉnh âm thực (dBTP) từ bản tóm tắt `ebur128=peak=true`; không đo được thì null. */
export function parseTruePeak(log: string): number | null {
  const peaks = [...log.matchAll(/Peak:\s*(-?[\d.]+)\s*dBTP/g)];
  const last = peaks.at(-1);
  return last ? Number(last[1]) : null;
}

/** Phụ đề lệch so với mốc canh giọng đọc (WhisperX): trung bình lệch vượt `SUBTITLE_DRIFT_TOLERANCE_SECONDS` mới báo, tránh ồn vì sai số nhỏ. */
export function subtitleDriftProblem(cues?: Cue[], alignedCues?: Cue[]): MachineQcProblem | null {
  if (!cues?.length || !alignedCues?.length) return null;
  const pairCount = Math.min(cues.length, alignedCues.length);
  let totalDrift = 0;
  for (let i = 0; i < pairCount; i++) totalDrift += Math.abs(cues[i].start - alignedCues[i].start);
  const averageDrift = totalDrift / pairCount;
  if (averageDrift <= SUBTITLE_DRIFT_TOLERANCE_SECONDS) return null;
  return { kind: "subtitle_drift", note: `Phụ đề lệch trung bình ${averageDrift.toFixed(2)} giây so với mốc giọng đọc` };
}

/** QC máy gộp (§8.1): đo file thật bằng ffmpeg rồi chấm theo mọi tiêu chí kỹ thuật, trả danh sách lỗi + điểm kỹ thuật. */
export async function machineQc({ file, expectedSeconds, cues, alignedCues, images }: MachineQcInput): Promise<MachineQc> {
  const measured = await duration(file);
  const problems: MachineQcProblem[] = [];

  const lengthProblem = durationDriftProblem(measured, expectedSeconds);
  if (lengthProblem) problems.push(lengthProblem);

  const videoLog = await ffmpegLog([
    "-i", file, "-an",
    "-vf", `blackdetect=d=${BLACK_MIN_SECONDS}:pix_th=${BLACK_PIX_THRESHOLD},freezedetect=n=${FREEZE_NOISE_DB}dB:d=${FREEZE_MIN_SECONDS}`,
    "-f", "null", "-",
  ]);
  const blackProblem = blackoutProblem(videoLog);
  if (blackProblem) problems.push(blackProblem);
  for (const freeze of parseFreeze(videoLog))
    problems.push({ at: freeze.at, kind: "freeze", note: `Hình đứng im ${freeze.duration.toFixed(1)} giây ở giây ${Math.round(freeze.at)}` });

  const audioLog = await ffmpegLog([
    "-i", file, "-vn",
    "-af", `silencedetect=n=${SILENCE_NOISE_DB}dB:d=${SILENCE_MIN_SECONDS_DEFAULT},ebur128=peak=true`,
    "-f", "null", "-",
  ]);
  for (const silence of parseSilence(audioLog))
    problems.push({ at: silence.at, kind: "silence", note: `Mất tiếng ${silence.duration.toFixed(1)} giây ở giây ${Math.round(silence.at)}` });

  const truePeak = parseTruePeak(audioLog);
  if (truePeak != null && truePeak > QC.truePeakDbtp)
    problems.push({ kind: "clipping", note: `Đỉnh âm ${truePeak.toFixed(1)} dBTP vượt ngưỡng ${QC.truePeakDbtp} dBTP — rè` });

  const lufs = parseIntegratedLufs(audioLog);
  if (lufs != null && (lufs < QC.lufs[0] || lufs > QC.lufs[1]))
    problems.push({ kind: "loudness", note: `Âm lượng ${lufs.toFixed(1)} LUFS ngoài [${QC.lufs[0]}, ${QC.lufs[1]}]` });

  const driftProblem = subtitleDriftProblem(cues, alignedCues);
  if (driftProblem) problems.push(driftProblem);

  problems.push(...imageLicenseProblems(images ?? []));

  return { pass: problems.length === 0, technicalScore: technicalScoreOf(problems), problems };
}
