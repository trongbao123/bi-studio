/** Tên file ảnh lưới (sprite) lưu cạnh video dài. */
export const STORYBOARD_FILE = "storyboard.jpg";

/** Số cột của ảnh lưới storyboard. */
export const STORYBOARD_COLS = 10;

/** Kích thước một ô khung hình trong ảnh lưới, đơn vị pixel. */
export const STORYBOARD_CELL = { w: 320, h: 180 } as const;

/** Độ dài tối đa một đoạn khi gộp cue không có mốc cảnh, đơn vị giây. */
export const MAX_SEGMENT_SECONDS = 20;

/** Số ký tự tối đa của ghi chú trả lại video. */
export const MAX_RETURN_NOTE_CHARS = 2000;

/** Số giây trong một phút, dùng khi đổi giây sang mm:ss. */
export const SECONDS_PER_MINUTE = 60;

/** Số chữ số tối thiểu của phút và giây trong mốc mm:ss. */
export const TIMECODE_MIN_DIGITS = 2;

/** Dấu gạch nối giữa mốc đầu và mốc cuối trong một dòng ghi chú trả lại. */
export const RETURN_NOTE_RANGE_SEPARATOR = "–";
