/** Trạng thái video (`videos.status`) mà dải sáu bước dùng để suy bước Kiểm tra và Duyệt & đăng. */
export enum RenderStatus {
  /** Đang xếp hàng chờ dựng. */
  Queued = "queued",
  /** Đang dựng. */
  Rendering = "rendering",
  /** Dựng xong, sẵn sàng đăng. */
  Ready = "ready",
  /** Dựng hoặc đăng bị lỗi. */
  Failed = "failed",
  /** Đã đăng. */
  Published = "published",
  /** Chờ chủ kênh duyệt. */
  AwaitingApproval = "awaiting_approval",
  /** Máy QC giữ lại. */
  Held = "held",
}
