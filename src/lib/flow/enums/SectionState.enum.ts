/** Trạng thái một đoạn ghép trong `videos.progress.sections`. */
export enum SectionState {
  /** Đang ghép. */
  Run = "run",
  /** Đã ghép xong. */
  Done = "done",
  /** Ghép lỗi. */
  Error = "error",
}
