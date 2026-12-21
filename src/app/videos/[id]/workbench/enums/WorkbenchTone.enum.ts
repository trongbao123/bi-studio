/** Màu trạng thái dùng thống nhất cho chip, thẻ và đoạn của xưởng. */
export enum WorkbenchTone {
  /** Đang chạy: xanh. */
  Run = "run",
  /** Chờ, cần chạy lại hoặc cảnh báo: cam. */
  Warn = "warn",
  /** Lỗi hoặc bị chặn: đỏ. */
  Bad = "bad",
  /** Đã xong: xám hoặc xanh ngọc nhạt. */
  Done = "done",
}
