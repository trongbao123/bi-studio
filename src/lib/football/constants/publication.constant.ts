/** Lý do từ chối duyệt hay đăng bản tin quá hạn. */
export const FOOTBALL_PUBLISH_EXPIRED_MESSAGE = "Bản tin đã quá hạn đăng (bản sáng tới 16:00 cùng ngày, bản tối tới 10:00 hôm sau, giờ VN) — không đăng tin cũ.";

/** Lý do từ chối đường đăng không do chủ kênh duyệt. */
export const FOOTBALL_OWNER_ONLY_MESSAGE = "Video bóng đá chỉ đăng khi chủ kênh bấm duyệt.";

/** Lý do từ chối đăng video lịch sử khi kênh YouTube đã chuyển sang bóng đá. */
export const HISTORY_REPURPOSED_MESSAGE =
  "Kênh YouTube đang nối cho bong-da trùng kênh lịch sử (hoặc kênh lịch sử không có mã kênh để so) — video lịch sử không đăng lên kênh đã đổi sang bóng đá.";

/** Mở đầu lý do ghi trên video chủ kênh đã bỏ. */
export const FOOTBALL_DROPPED_PREFIX = "Chủ kênh bỏ bản này: ";

/** Câu báo sau khi bỏ một bản. */
export const FOOTBALL_DROPPED_DONE_MESSAGE = "Đã bỏ bản này — không dựng lại, không đăng. Khung sau làm bản mới.";

/** Câu báo khi video không còn ở trạng thái bỏ được. */
export const FOOTBALL_DROP_REFUSED_MESSAGE = "Không bỏ được: video không ở hàng chờ duyệt/giữ lại.";

/** Lý do ghi lên video bị gỡ khỏi hàng duyệt vì quá hạn đăng. */
export const EDITION_OVERDUE_REASON = "Bản tin quá hạn đăng, đã gỡ khỏi hàng duyệt.";

/** Nhắc chủ kênh khi còn ngần này là hết hạn đăng. */
export const EDITION_REMINDER_MS = 3_600_000;

/** Đuôi khoá tin báo quá hạn đăng của một khung. */
export const FOOTBALL_OVERDUE_SUFFIX = ":overdue";

/** Đuôi khoá tin nhắc trước hạn đăng của một khung. */
export const FOOTBALL_REMINDER_SUFFIX = ":reminder";

/** Thư mục dựng của kênh bóng đá; mỗi video một thư mục con theo mã. */
export const FOOTBALL_RENDER_ROOT = ".render/football";

/** Số cảnh báo biên tập chép vào tin chờ duyệt. */
export const FOOTBALL_WARNING_LIMIT = 3;

/** Độ dài tối đa của một cảnh báo trong tin. */
export const FOOTBALL_WARNING_CHARS = 160;

/** Lệnh con của football-due.ts hỏi video đang dở. */
export const FOOTBALL_PENDING_COMMAND = "pending";

/** Tên đầu ra của lệnh hỏi video đang dở. */
export const FOOTBALL_PENDING_OUTPUT = "video";

/** Giữ chỗ đăng quá ngần này mà chưa lượt nào gửi file thì coi là lượt đăng không chạy. */
export const UPLOAD_STALL_MS = 1_800_000;

/** Lý do ghi lên video được nhả khỏi lượt đăng không chạy. */
export const UPLOAD_STALLED_REASON = "Lượt đăng không chạy: quá 30 phút chưa gửi file. Bấm “Đăng lại”.";

/** Đuôi khoá tin báo lượt đăng không chạy. */
export const FOOTBALL_STALLED_SUFFIX = ":stalled";

/** Lý do ghi lên video mà job dựng bỏ dở. */
export const EDITION_ABANDONED_REASON = "Job dựng dừng giữa chừng và khung đã đóng.";

/** Khoá báo một lần khi thiếu prompt: `football_prompts:<seriesId>`. */
export const FOOTBALL_PROMPT_NOTICE_PREFIX = "football_prompts:";

/** Tên đầu ra của bước kiểm việc trong workflow. */
export const FOOTBALL_DUE_OUTPUT = "series";
