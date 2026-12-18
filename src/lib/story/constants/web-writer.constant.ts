/** Tiền tố khoá `app_settings` đánh dấu chương đang được extension viết trên web. */
export const WEB_WRITE_LEASE_PREFIX = "webWriteLease:";

/** Thời gian giữ chương cho một lượt viết web; quá hạn thì chương được giao lại. */
export const WEB_WRITE_LEASE_MS = 40 * 60_000;

/** Dặn web AI trả đúng một JSON để Studio đọc tự động. */
export const WEB_WRITE_JSON_INSTRUCTION = [
  "ĐỊNH DẠNG TRẢ VỀ (bắt buộc): chỉ trả MỘT khối JSON duy nhất, không lời dẫn trước hay sau:",
  "{\"title\": \"<tên truyện>\", \"content\": \"<toàn bộ truyện, các đoạn cách nhau bằng \\n\\n>\"}",
].join("\n");

/** Trạng thái chương mới có dàn ý, chưa có truyện — loại chương extension nhận viết. */
export const WEB_WRITE_CHAPTER_STATUS = "outline" as const;
