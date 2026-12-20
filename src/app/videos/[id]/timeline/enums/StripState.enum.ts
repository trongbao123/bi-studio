/** Trạng thái một bước trên dải sáu bước của trang video. */
export enum StripState {
  /** Bước đã xong. */
  Done = "done",
  /** Bước đang chạy hoặc đang chờ chủ kênh. */
  Run = "run",
  /** Bước chưa tới lượt. */
  Wait = "wait",
  /** Bước bị lỗi. */
  Error = "error",
}
