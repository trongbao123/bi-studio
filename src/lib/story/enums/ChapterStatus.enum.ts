/** Trạng thái duyệt của chương, khớp enum `chapter_status` trong cơ sở dữ liệu. */
export enum ChapterStatus {
  /** Mới có dàn ý, chưa viết. */
  Outline = "outline",
  /** Có bản nháp chờ duyệt. */
  Draft = "draft",
  /** Đã duyệt. */
  Approved = "approved",
}
