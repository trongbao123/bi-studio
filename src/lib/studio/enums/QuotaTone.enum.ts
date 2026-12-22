/** Mức dùng của một nguồn hạn mức. */
export enum QuotaTone {
  /** Còn dưới ngưỡng sắp cạn. */
  Ok = "ok",
  /** Đã dùng từ ngưỡng sắp cạn, chưa hết. */
  NearlyOut = "nearly-out",
  /** Đã hết hạn mức. */
  Out = "out",
  /** Nguồn không trả số để so. */
  Unknown = "unknown",
}
