/** Trạng thái tải lên YouTube mà quyết định duyệt/đăng phân biệt. */
export enum EditorUploadStatus {
  /** Đang tải lên YouTube. */
  Uploading = "uploading",
  /** Đã hẹn giờ đăng. */
  Scheduled = "scheduled",
  /** Chưa tải lên. */
  None = "none",
  /** Lần tải lên gần nhất thất bại. */
  Failed = "failed",
}
