import type { CrewRoleId } from "@/lib/crew/roster";

/** Tiền tố khoá `app_settings` đánh dấu chương đang được extension viết trên web. */
export const WEB_WRITE_LEASE_PREFIX = "webWriteLease:";

/** Thời gian giữ chương cho một lượt viết web; quá hạn thì chương được giao lại. */
export const WEB_WRITE_LEASE_MS = 40 * 60_000;

/** Luật mở đầu cho truyện viết trên web, ưu tiên hơn yêu cầu mở đầu trong prompt: lời chào không làm đứt câu thoại. */
export const WEB_WRITE_OPENING_INSTRUCTION =
  "LỜI CHÀO KÊNH (ưu tiên hơn yêu cầu mở đầu ở trên): nếu truyện có lời chào kênh, đặt lời chào kênh thành đoạn riêng sau đoạn mở đầu; lời chào không đứng trước câu thoại mở đầu và không chen giữa câu thoại đó với phần dẫn của nó.";

/** Dặn web AI trả đúng một JSON để Studio đọc tự động. */
export const WEB_WRITE_JSON_INSTRUCTION = [
  "ĐỊNH DẠNG TRẢ VỀ (bắt buộc): chỉ trả MỘT khối JSON duy nhất, không lời dẫn trước hay sau:",
  "{\"title\": \"<tên truyện>\", \"content\": \"<toàn bộ truyện, các đoạn cách nhau bằng \\n\\n>\"}",
].join("\n");

/** Dặn web AI trả JSON khi viết lại hồi đầu. */
export const WEB_WRITE_REWRITE_JSON_INSTRUCTION =
  "ĐỊNH DẠNG TRẢ VỀ (bắt buộc): chỉ trả MỘT khối JSON: {\"content\": \"<toàn bộ hồi đầu viết lại, các đoạn cách nhau bằng \\n\\n>\"}";

/** Trạng thái chương mới có dàn ý, chưa có truyện — loại chương extension nhận viết. */
export const WEB_WRITE_CHAPTER_STATUS = "outline" as const;

/** Tiền tố khoá `app_settings` chứa bản nháp gom qua các hồi viết trên web. */
export const WEB_WRITE_DRAFT_PREFIX = "webWriteDraft:";

/** Dặn web AI trả JSON cho các hồi viết tiếp trong cùng khung chat. */
export const WEB_WRITE_PART_JSON_INSTRUCTION = [
  "Viết tiếp ngay sau đoạn cuối bạn vừa viết trong cuộc trò chuyện này, không lặp lại đoạn cũ.",
  "ĐỊNH DẠNG TRẢ VỀ (bắt buộc): chỉ trả MỘT khối JSON: {\"content\": \"<phần truyện mới, các đoạn cách nhau bằng \\n\\n>\"}",
].join("\n");

/** Một hồi web trả về ít hơn số từ này coi như bị cắt/lấy nhầm lúc chưa viết xong. */
export const WEB_PART_MIN_WORDS = 300;

/** Giá trị biến LIFE_WRITER_SOURCE giao việc viết chuyện đời cho web (daily không viết bằng AI máy). */
export const LIFE_WRITER_SOURCE_WEB = "web";

/** Giá trị bật của WEB_WRITER_AUTO_APPROVE. */
export const WEB_WRITER_AUTO_APPROVE_ON = "1";

/** Báo lỗi khi câu trả lời web không có JSON. */
export const WEB_ANSWER_NO_JSON_ERROR = "Web chưa trả JSON (có thể lấy chữ khi web chưa viết xong).";

/** Báo lỗi khi một hồi quá ngắn. */
export const WEB_ANSWER_SHORT_ERROR = "Hồi web trả về quá ngắn — nghi bị cắt giữa chừng.";

/** Trạng thái chương web viết xong khi chưa bật tự duyệt — chờ chủ kênh đọc. */
export const WEB_WRITE_DRAFT_STATUS = "draft" as const;

/** Khoá `app_settings` chứa nhật ký viết bằng web (mới nhất trước). */
export const WEB_WRITE_LOG_KEY = "webWriterLog";

/** Nhật ký giữ chừng này sự kiện gần nhất. */
export const WEB_WRITE_LOG_CAP = 80;

/** Không nhận thêm hồi nào trong chừng này phút thì trang theo dõi báo lượt viết đang đứng. */
export const WEB_WRITE_STALL_MINUTES = 12;

/** Trang theo dõi hiện chừng này chương kế tiếp đang chờ viết. */
export const WEB_WRITE_QUEUE_PREVIEW = 5;

/** Tiêu đề khối góp ý gần đây của chủ kênh trong prompt viết (cùng chữ với đường viết bằng AI máy ở service). */
export const WEB_WRITE_OWNER_GUIDANCE_TITLE = "Chủ kênh đã góp ý gần đây";

/** Báo khi chương đang bị khoá viết lại theo ngách tuổi già. */
export const WEB_WRITE_HELD_ERROR = "Chương đang chờ viết lại hoặc chờ chủ kênh duyệt bản tuổi già, không viết bằng web.";

/** Báo khi chương không còn ở trạng thái chờ viết (đã có truyện từ nơi khác). */
export const WEB_WRITE_NOT_WAITING_ERROR = "Chương không còn chờ viết bằng web (đã có truyện hoặc đã duyệt).";

/** Vai trong Sổ kinh nghiệm mà bài học viết truyện của đội phim áp vào prompt web. */
// clean-scan-allow: CrewRoleId là union chuỗi của roster, chưa có enum
export const WEB_WRITE_LESSON_ROLE: CrewRoleId = "writer";
