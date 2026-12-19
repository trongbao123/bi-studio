/** Kiểu ô của một bước trên một hàng chương. */
export enum StepKind {
  /** Bước đã xong. */
  Done = "done",
  /** Bước đang dừng. */
  Current = "current",
  /** Bước chưa tới. */
  Upcoming = "upcoming",
}
