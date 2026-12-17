import { WriteProgressStep } from "../enums/WriteProgressStep.enum";

/** Tiền tố khoá `app_settings` lưu tiến độ viết, nối với mã chương. */
export const WRITE_PROGRESS_KEY_PREFIX = "write_progress:";

/** Khoảng tối thiểu giữa hai lần ghi tiến độ của cùng một chương. */
export const WRITE_PROGRESS_THROTTLE_MS = 5_000;

/** Quá thời gian này không cập nhật thì lượt "đang chạy" coi như đã dừng đột ngột. */
export const WRITE_PROGRESS_STALE_MS = 20 * 60_000;

/** Lượt đang chạy không cập nhật quá cửa sổ này thì không còn nằm trong danh sách "Đang viết". */
export const WRITE_PROGRESS_LIST_WINDOW_MS = 60 * 60_000;

/** Số từ cuối của bản nháp hiện ra làm đoạn xem trước. */
export const WRITE_PROGRESS_PREVIEW_WORDS = 120;

/** Số ký tự tối đa của lý do lỗi lưu kèm tiến độ. */
export const WRITE_PROGRESS_REASON_CHARS = 300;

/** Chu kỳ trình duyệt hỏi lại tiến độ. */
export const WRITE_PROGRESS_POLL_MS = 10_000;

/** Nhãn tiếng Việt của từng bước viết. */
export const WRITE_PROGRESS_STEP_LABELS: Record<WriteProgressStep, string> = {
  [WriteProgressStep.Outline]: "Dàn ý",
  [WriteProgressStep.Architect]: "Architect dựng hồ sơ truyện",
  [WriteProgressStep.Writer]: "Writer đang viết",
  [WriteProgressStep.Opening]: "Chấm mở đầu",
  [WriteProgressStep.Doctor]: "Script Doctor chấm và sửa",
  [WriteProgressStep.Saving]: "Lưu bản nháp",
};

/** Tiền tố lý do của thẻ tiến độ "xong" khi bản viết dưới ngưỡng và đang chờ chủ kênh duyệt. */
export const WRITE_PROGRESS_BELOW_THRESHOLD_NOTE = "dưới ngưỡng — chờ chủ kênh duyệt";
