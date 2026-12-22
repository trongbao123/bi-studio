/** Trạng thái một bước của pipeline video (`videos.progress.steps`). */
export enum ChapterVideoStepState {
  /** Chờ tới lượt. */
  Wait = "wait",
  /** Đang chạy. */
  Run = "run",
  /** Xong. */
  Done = "done",
  /** Lỗi. */
  Error = "error",
  /** Bước không cần chạy cho video này, coi như xong. */
  Skip = "skip",
}
