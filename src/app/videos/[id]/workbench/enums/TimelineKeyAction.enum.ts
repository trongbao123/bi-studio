/** Việc chạy khi bấm phím trong vùng timeline. */
export enum TimelineKeyAction {
  /** Sang đoạn trước. */
  PreviousSegment = "previous-segment",
  /** Sang đoạn sau. */
  NextSegment = "next-segment",
  /** Phát hoặc dừng. */
  TogglePlay = "toggle-play",
}
