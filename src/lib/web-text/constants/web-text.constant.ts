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

/** Video vừa được đẩy trong khoảng này thì chưa đẩy lại (khớp hạn đẩy lại của hàng dựng). */
export const WEB_TEXT_REDISPATCH_MS = 30 * 60_000;

/** Số câu sai khuôn tối đa của một bước. */
export const WEB_TEXT_MAX_BAD_ANSWERS = 3;

/** Số lượt extension hỏng liên tiếp thì lùi dòng lệnh. */
export const WEB_TEXT_MAX_SITE_FAILURES = 3;

/** Số lần phát lại lỗi liên tiếp thì coi là lỗi thật, không phải DB chập chờn. */
export const WEB_TEXT_MAX_REPLAY_FAILURES = 3;

/** Số câu trả lời tối đa của một video, tính cả câu sai. */
export const WEB_TEXT_MAX_ANSWERS = 9;

/** Nhãn trạng thái của bước Dựng khi video chờ chữ. */
export const WEB_TEXT_STATE_LABEL = "Chờ chữ";

/** Tiêu đề hộp việc khi video chờ chữ. */
export const WEB_TEXT_HEADING = "Chờ chữ từ trình duyệt";

/** Nút cho AI dòng lệnh làm thay. */
export const WEB_TEXT_FALLBACK_LABEL = "Cho AI dòng lệnh làm thay";

/** Việc đang chờ theo job AI. */
export const WEB_TEXT_STEP_LABELS: Readonly<Record<string, string>> = {
  seo: "viết tiêu đề, mô tả và chữ ảnh bìa",
  "fact-check": "kiểm định tiêu đề, mô tả và chữ ảnh bìa",
};

/** Việc đang chờ khi extension chưa nhận lượt nào. */
export const WEB_TEXT_UNCLAIMED_LABEL = "làm tiêu đề, mô tả và chữ ảnh bìa";

/** Hướng dẫn chủ kênh khi đang chờ. */
export const WEB_TEXT_USER_HINT = "Mở Chrome có extension BI Studio Web (đã đăng nhập chatgpt.com) rồi bấm Bắt đầu.";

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
