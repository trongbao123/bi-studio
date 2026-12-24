/** Tình trạng của một video, xếp theo độ ưu tiên hiển thị. */
export enum MonitorState {
  /** Video cũ: kênh hoặc truyện đã ngưng, hoặc đã có bản mới. */
  Old = "old",
  /** Hỏng thật, không tự khỏi. */
  Broken = "broken",
  /** Đứng cho tới khi chủ kênh làm một việc. */
  NeedsOwner = "needs-owner",
  /** Lâu hơn thường lệ nhưng chưa cần bấm. */
  Slow = "slow",
  /** Chờ bình thường. */
  Waiting = "waiting",
  /** Máy đang làm. */
  Running = "running",
}
