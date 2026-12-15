/** Các trạng thái crew job dùng bởi runner biên tập RADIO. */
export enum RadioJobStatus {
  /** Studio đã ghi yêu cầu. */
  Queued = "queued",
  /** Runner đã nhận việc. */
  Running = "running",
  /** Runner đã lưu kết quả. */
  Done = "done",
  /** Thử lại sẽ mở job mới. */
  Failed = "failed",
}
