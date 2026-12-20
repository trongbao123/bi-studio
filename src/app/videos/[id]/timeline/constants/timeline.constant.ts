/** Chu kỳ tự làm mới trang khi video còn đang dựng, tính bằng mili giây. */
export const LIVE_REFRESH_MS = 5000;

/** Chu kỳ làm mới chậm khi máy còn dựng nhưng chưa bước nào chạy (xếp hàng, giữa hai bước), mili giây. */
export const LIVE_SLOW_REFRESH_MS = 60_000;

/** Chiều rộng một ô đoạn trên dải thời gian, pixel. */
export const CELL_WIDTH_PX = 96;

/** Chiều cao một ô đoạn trên dải thời gian, pixel. */
export const CELL_HEIGHT_PX = 54;

/** Cứ bao nhiêu ô thì thước thời gian ghi một mốc giờ. */
export const RULER_EVERY_CELLS = 5;

/** Số đoạn đã đọc tối thiểu trước khi dám ước lượng thời gian còn lại. */
export const MIN_PARTS_FOR_ETA = 3;

/** Số mili giây trong một phút, dùng đổi thời gian còn lại sang phút. */
export const MS_PER_MINUTE = 60_000;

/** Số chữ số tối thiểu của phút và giây trong mốc mm:ss. */
export const CLOCK_DIGITS = 2;

/** Câu hiện khi video chưa có đoạn nào để vẽ. */
export const NO_SEGMENTS_TEXT = "Chưa có đoạn nào. Dải đoạn sẽ hiện khi máy bắt đầu đọc giọng hoặc dựng cảnh.";

/** Hệ số đổi tỉ lệ 0–1 sang phần trăm trong CSS. */
export const PERCENT = 100;
