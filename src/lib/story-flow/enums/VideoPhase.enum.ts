/** Giai đoạn của video gom từ trạng thái DB, để chọn cách hiển thị. */
export enum VideoPhase {
  /** Đang chờ hoặc đang dựng. */
  Rendering = "rendering",
  /** Dựng lỗi. */
  Failed = "failed",
  /** Chờ chủ kênh duyệt (kể cả QC giữ lại). */
  Review = "review",
  /** Đã duyệt, chờ đăng. */
  Scheduled = "scheduled",
  /** Đã đăng. */
  Published = "published",
}
