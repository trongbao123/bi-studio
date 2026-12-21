/** Trạng thái đăng YouTube của video (`videos.upload_status`). */
export enum ChapterUploadStatus {
  /** Chưa đăng. */
  None = "none",
  /** Đang đăng. */
  Uploading = "uploading",
  /** Đã hẹn giờ. */
  Scheduled = "scheduled",
  /** Đăng lỗi. */
  Failed = "failed",
}
