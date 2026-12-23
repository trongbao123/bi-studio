/** Khoá `app_settings` bật việc chữ qua browser; giá trị là danh sách job, thiếu hoặc rỗng = tắt (mặc định). */
export const WEB_TEXT_JOBS_KEY = "web_text_jobs";

/** Job bật làm metadata chuyện đời qua browser. */
export const WEB_TEXT_METADATA_JOB = "seo";

/** Tiền tố khoá `app_settings` của bản ghi việc metadata một video. */
export const WEB_TEXT_RECORD_PREFIX = "web_text:seo:";

/** Tiền tố khoá `app_settings` giữ chỗ việc metadata một video. */
export const WEB_TEXT_LEASE_PREFIX = "web_text_lease:seo:";

/** Giữ chỗ một việc bấy lâu; dài hơn hạn extension chờ một lượt (12 phút). */
export const WEB_TEXT_LEASE_MS = 15 * 60_000;

/** Chờ browser quá mức này thì lùi về AI dòng lệnh. Hằng tạm, chủ kênh chưa chốt. */
export const WEB_TEXT_WAIT_LIMIT_MS = 6 * 60 * 60_000;

/** Số câu sai khuôn tối đa của một bước. */
export const WEB_TEXT_MAX_BAD_ANSWERS = 3;

/** Số câu trả lời tối đa của một video, tính cả câu sai. */
export const WEB_TEXT_MAX_ANSWERS = 9;

/** Model ghi ở tiến độ dựng khi metadata làm trên browser. */
export const WEB_TEXT_MODEL = "chatgpt-web";

/** Dòng kết của mọi prompt gửi browser; extension chỉ đọc trả lời sau dòng này. */
export const WEB_TEXT_SENTINEL = "HẾT YÊU CẦU";

/** Số ký tự mã lượt. */
export const WEB_TEXT_TURN_ID_LENGTH = 8;

/** Báo khi câu trả lời thuộc lượt cũ hoặc việc không còn chờ. */
export const WEB_TEXT_STALE_ERROR = "Câu trả lời thuộc lượt cũ, truyện đã đổi hoặc việc không còn chờ browser.";

/** Lỗi đưa vào lượt sửa khi trả lời không có JSON đúng khuôn. */
export const WEB_TEXT_NO_ENVELOPE_ERROR = "không có đối tượng JSON đủ hai khoá bi_answer và data (có thể bị cụt).";
