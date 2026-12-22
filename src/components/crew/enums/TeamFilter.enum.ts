/** Bộ lọc của lưới Đội AI (giá trị trong `?f=`). */
export enum TeamFilter {
  /** Mọi vai chính. */
  All = "all",
  /** Chỉ vai đang làm. */
  Working = "working",
  /** Chỉ vai cần xử lý. */
  Attention = "attention",
  /** Chỉ vai rảnh. */
  Idle = "idle",
}
