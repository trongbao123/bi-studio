/** Trạng thái bản ghi việc chữ. */
export enum WebTextStatus {
  /** Đang chờ browser; render bị chặn. */
  Pending = "pending",
  /** Đã có kết quả, render dùng được. */
  Ready = "ready",
  /** Đã lùi về AI dòng lệnh. */
  Fallback = "fallback",
  /** Bản giữ đã dùng để xuất video; xếp hàng lại thì làm mới. */
  Spent = "spent",
}
