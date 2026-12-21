/** Trạng thái của khung trình phát. */
export enum StageKind {
  /** Có video và đang xem được. */
  Playing = "playing",
  /** Chưa có video để xem. */
  Empty = "empty",
  /** Có video nhưng trình duyệt không mở được. */
  Failed = "failed",
}
