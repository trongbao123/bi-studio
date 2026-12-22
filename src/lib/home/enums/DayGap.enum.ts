/** Tình trạng thiếu video hẹn đăng của một ngày. */
export enum DayGap {
  /** Không thiếu hoặc ngày đã qua. */
  None = "none",
  /** Thiếu video của một số kênh. */
  MissingChannel = "missing-channel",
  /** Chưa hẹn video nào. */
  Empty = "empty",
}
