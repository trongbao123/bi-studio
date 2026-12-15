/** Trạng thái nhập file chuẩn hóa trên runner. */
export enum RadioImportStatus {
  /** Đã xếp hàng. */
  Pending = "pending",
  /** File đã có trên Release. */
  Ready = "ready",
  /** Có thể yêu cầu nhập lại. */
  Failed = "failed",
}
