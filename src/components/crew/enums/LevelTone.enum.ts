/** Mức màu của chip và dòng trạng thái (luôn đi kèm chữ, không chỉ dùng màu). */
export enum LevelTone {
  /** Ổn. */
  Ok = "ok",
  /** Cần chú ý. */
  Warn = "warn",
  /** Lỗi. */
  Bad = "bad",
  /** Đang chạy. */
  Run = "run",
  /** Trung tính. */
  Idle = "idle",
}
