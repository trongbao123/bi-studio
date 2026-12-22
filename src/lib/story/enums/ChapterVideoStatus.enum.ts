/** Trạng thái video trong cơ sở dữ liệu (`video_status`), dùng để so sánh trong dải quy trình chương. */
export enum ChapterVideoStatus {
  /** Chờ dựng. */
  Queued = "queued",
  /** Đang dựng. */
  Rendering = "rendering",
  /** Dựng xong, chờ đăng. */
  Ready = "ready",
  /** Dựng lỗi. */
  Failed = "failed",
  /** Đã đăng. */
  Published = "published",
  /** QC xong, chờ chủ kênh duyệt video. */
  AwaitingApproval = "awaiting_approval",
  /** Bị giữ lại để sửa. */
  Held = "held",
}
