/** Trạng thái một ô trong lưới đoạn của màn tiến độ. */
export enum SectionCellState {
  /** Chưa tới lượt. */
  Todo = "todo",
  /** Đang ghép. */
  Run = "run",
  /** Đã ghép, chưa có clip xem trước. */
  Done = "done",
  /** Có clip xem được. */
  Viewable = "viewable",
  /** Ghép lỗi. */
  Error = "error",
}
