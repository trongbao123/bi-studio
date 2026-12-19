/** Màu hộp "Việc của bạn" theo tình huống. */
export enum OwnerTone {
  /** Đến lượt chủ kênh. */
  Waiting = "waiting",
  /** Bị dừng, cần xử lý. */
  Blocked = "blocked",
  /** Máy đang tự làm. */
  Machine = "machine",
  /** Đã đăng xong. */
  Done = "done",
}
