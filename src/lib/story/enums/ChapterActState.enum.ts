/** Trạng thái của một hồi trong timeline và cây hồi của trang chương. */
export enum ChapterActState {
  /** Hồi đã có chữ. */
  Done = "done",
  /** Hồi AI đang viết. */
  Writing = "writing",
  /** Hồi chưa có chữ. */
  Pending = "pending",
  /** Hồi Doctor chấm yếu nhất. */
  Weak = "weak",
}
