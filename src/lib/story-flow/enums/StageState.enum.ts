/** Tình trạng của bước đang dừng. */
export enum StageState {
  /** Chưa bắt đầu, đợi người bấm làm. */
  Todo = "todo",
  /** Đợi chủ kênh xem và quyết định. */
  Waiting = "waiting",
  /** Máy đang làm, không cần ai bấm. */
  Running = "running",
  /** Hỏng, phải xử lý mới chạy tiếp. */
  Blocked = "blocked",
  /** Cả vòng đời đã xong (đã đăng). */
  Done = "done",
}
