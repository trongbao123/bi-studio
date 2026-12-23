/** Khối trong danh sách video. */
export enum HubGroup {
  /** Chờ chủ kênh: duyệt, sửa chương hoặc mở extension. */
  Waiting = "waiting",
  /** Máy đang dựng hoặc xếp hàng. */
  Running = "running",
  /** Chờ đăng. */
  Ready = "ready",
  /** Đã đăng. */
  Published = "published",
  /** Lỗi dựng. */
  Failed = "failed",
}
