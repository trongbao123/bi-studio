/** Trạng thái một lượt viết chương đang được theo dõi. */
export enum WriteProgressStatus {
  /** Lượt viết đang chạy. */
  Running = "running",
  /** Lượt viết đã kết thúc bình thường. */
  Done = "done",
  /** Lượt viết dừng vì lỗi. */
  Failed = "failed",
}
