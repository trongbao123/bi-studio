/** Pha của một lượt dựng trên màn tiến độ. */
export enum RenderPhase {
  /** Chờ chủ kênh mở trình duyệt vẽ ảnh. */
  Waiting = "waiting",
  /** Đã vẽ đủ, chờ máy nhận việc. */
  Drawn = "drawn",
  /** Chờ máy, không có hàng vẽ. */
  Queued = "queued",
  /** Máy đang chạy các bước trước khi ghép. */
  Preparing = "preparing",
  /** Đang ghép hoặc hoàn thiện video. */
  Composing = "composing",
  /** Dựng lỗi. */
  Failed = "failed",
}
