/** Trạng thái làm việc của trang chương, quyết định nút chính ở thanh trên. */
export enum ChapterPageState {
  /** AI đang viết chương. */
  Writing = "writing",
  /** Lượt viết gần nhất lỗi hoặc dừng đột ngột. */
  Error = "error",
  /** Chương đã duyệt nhưng video đang giữ để chủ kênh sửa kịch bản. */
  Held = "held",
  /** Chương mới có dàn ý, chưa viết. */
  Outline = "outline",
  /** Bản nháp chờ chủ kênh duyệt. */
  PendingReview = "pending-review",
  /** Chương đã duyệt. */
  Approved = "approved",
}
