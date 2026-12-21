/** Loại nút chính duy nhất trên thanh trên của trang chương. */
export enum ChapterPrimaryKind {
  /** Nút tắt báo AI đang viết. */
  Busy = "busy",
  /** Gọi AI viết hoặc viết lại chương. */
  Write = "write",
  /** Lưu bản sửa và dựng lại video đang giữ. */
  SaveHeld = "save-held",
  /** Duyệt chương. */
  Approve = "approve",
  /** Mở video của chương. */
  ViewVideo = "view-video",
  /** Không có nút chính. */
  None = "none",
}
