import {
  MAX_RETURN_NOTE_CHARS,
  RETURN_NOTE_RANGE_SEPARATOR,
  SECONDS_PER_MINUTE,
  TIMECODE_MIN_DIGITS,
} from "./constants/storyboard.constant";

/** Một ghi chú của chủ kênh gắn với khoảng thời gian trong video. */
type ReturnNote = {
  /** Giây bắt đầu đoạn được ghi chú. */
  at: number;
  /** Giây kết thúc đoạn được ghi chú. */
  until: number;
  /** Nội dung ghi chú. */
  note: string;
};

/**
 * Định dạng số giây thành mm:ss.
 *
 * @param totalSeconds - Số giây từ đầu video; phần lẻ bị bỏ.
 * @returns Phút tính tổng (không tách giờ), phút và giây đệm số 0, ví dụ `71:49`.
 */
function formatTimecode(totalSeconds: number): string {
  const wholeSeconds = Math.floor(totalSeconds);
  const minutes = Math.floor(wholeSeconds / SECONDS_PER_MINUTE);
  const seconds = wholeSeconds % SECONDS_PER_MINUTE;
  const paddedMinutes = String(minutes).padStart(TIMECODE_MIN_DIGITS, "0");
  const paddedSeconds = String(seconds).padStart(TIMECODE_MIN_DIGITS, "0");

  return `${paddedMinutes}:${paddedSeconds}`;
}

/**
 * Định dạng một ghi chú thành dòng `[mm:ss–mm:ss] chữ`.
 *
 * @param entry - Ghi chú cần định dạng.
 * @returns Một dòng không có xuống dòng cuối.
 */
function formatReturnNoteLine(entry: ReturnNote): string {
  const range = `${formatTimecode(entry.at)}${RETURN_NOTE_RANGE_SEPARATOR}${formatTimecode(entry.until)}`;

  return `[${range}] ${entry.note}`;
}

/**
 * Ghép các ghi chú theo thời gian thành một văn bản trả lại video.
 *
 * @param notes - Ghi chú với mốc `at`/`until` tính bằng giây.
 * @returns Mỗi ghi chú một dòng `[mm:ss–mm:ss] chữ`, nối bằng xuống dòng; chuỗi rỗng khi không có ghi chú.
 */
export function composeReturnNote(notes: ReturnNote[]): string {
  const lines = notes.map(formatReturnNoteLine);

  return lines.join("\n");
}

/**
 * Cho biết văn bản vượt giới hạn ghi chú của `returnVideo`.
 *
 * @param text - Văn bản ghi chú đầy đủ.
 * @returns `true` khi dài hơn `MAX_RETURN_NOTE_CHARS` ký tự.
 */
export function returnNoteTooLong(text: string): boolean {
  const isOverLimit = text.length > MAX_RETURN_NOTE_CHARS;

  return isOverLimit;
}
