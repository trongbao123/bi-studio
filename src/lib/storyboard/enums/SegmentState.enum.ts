/** Trạng thái dựng của một ô trên timeline. */
export enum SegmentState {
  /** Ô đã dựng xong. */
  Done = "done",
  /** Ô đang được dựng. */
  Run = "run",
  /** Ô chưa tới lượt dựng. */
  Wait = "wait",
}
