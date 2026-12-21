/** Trạng thái một bước của dải quy trình chương. */
export enum ChapterFlowStatus {
  /** Bước đã xong. */
  Done = "done",
  /** Bước hiện tại đang chờ hoặc đang chạy. */
  Current = "current",
  /** Bước lỗi hoặc bị giữ lại. */
  Failed = "failed",
  /** Bước đã xong nhưng cần chủ kênh xem. */
  Review = "review",
  /** Bước chưa tới. */
  Upcoming = "upcoming",
}
