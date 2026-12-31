const FRAME_WIDTH = 1920;
const FRAME_HEIGHT = 1080;
const MIN_SECONDS = 3600;
const MAX_DRIFT_SECONDS = 1;
const MAX_BLACK_SECONDS = 1.5;
const MAX_SILENCE_SECONDS = 20;
const MIN_LOUDNESS = -20;
const MAX_LOUDNESS = -13;

/** Số đo của một video đã ghép. */
export interface VideoMeasure {
  /** Bề ngang khung hình. */
  width: number;
  /** Bề cao khung hình. */
  height: number;
  /** Độ dài đường hình, giây. */
  videoSeconds: number;
  /** Độ dài đường tiếng, giây; 0 khi không có tiếng. */
  audioSeconds: number;
  /** Độ dài dự kiến theo bản ghép giọng, giây. */
  plannedSeconds: number;
  /** Đoạn đen dài nhất, giây. */
  longestBlack: number;
  /** Đoạn câm dài nhất, giây. */
  longestSilence: number;
  /** Độ to trung bình, LUFS. */
  loudness: number;
}

/**
 * Chấm phần giọng ngay sau khi ghép, trước khi tốn công vẽ.
 * @param voice - độ dài và đoạn câm dài nhất của giọng
 * @returns các lỗi, rỗng khi đạt
 */
export function voiceProblems({ audioSeconds, longestSilence }: Pick<VideoMeasure, "audioSeconds" | "longestSilence">): string[] {
  const rules: [boolean, string][] = [
    [audioSeconds < MIN_SECONDS, `Lời kể dài ${audioSeconds.toFixed(0)} giây, chưa đủ 1 tiếng.`],
    [longestSilence > MAX_SILENCE_SECONDS, `Có khoảng câm ${longestSilence.toFixed(1)} giây.`],
  ];

  return rules.flatMap(([failed, message]) => (failed ? [message] : []));
}

/**
 * Chấm video trước khi đưa lên chờ duyệt.
 * @param measure - số đo thật của file
 * @returns các lỗi, rỗng khi đạt
 */
export function machineProblems(measure: VideoMeasure): string[] {
  const { width, height, videoSeconds, audioSeconds, plannedSeconds, longestBlack, loudness } = measure;
  const drift = Math.max(Math.abs(videoSeconds - plannedSeconds), Math.abs(audioSeconds - plannedSeconds));
  const rules: [boolean, string][] = [
    [audioSeconds === 0, "Video không có tiếng."],
    [width !== FRAME_WIDTH || height !== FRAME_HEIGHT, `Khung hình ${width}x${height}, phải là ${FRAME_WIDTH}x${FRAME_HEIGHT}.`],
    [drift > MAX_DRIFT_SECONDS, `Hình hoặc tiếng lệch ${drift.toFixed(1)} giây so với bản giọng.`],
    [longestBlack > MAX_BLACK_SECONDS, `Có khung đen ${longestBlack.toFixed(1)} giây.`],
    [loudness < MIN_LOUDNESS || loudness > MAX_LOUDNESS, `Độ to ${loudness.toFixed(1)} LUFS, phải từ ${MIN_LOUDNESS} tới ${MAX_LOUDNESS} LUFS.`],
  ];
  const fileProblems = rules.flatMap(([failed, message]) => (failed ? [message] : []));

  return [...voiceProblems(measure), ...fileProblems];
}
