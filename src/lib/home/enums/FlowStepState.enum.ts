/** Trạng thái một bước của dải quy trình chương. */
export enum FlowStepState {
  /** Đã xong. */
  Done = "done",
  /** Bước hiện tại. */
  Current = "current",
  /** Bước hiện tại bị lỗi hoặc dừng. */
  Failed = "failed",
  /** Chưa tới. */
  Todo = "todo",
}
