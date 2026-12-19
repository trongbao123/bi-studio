/** Kết luận của một tiêu chí QC so với ngưỡng. */
export enum QcVerdict {
  /** Điểm đạt ngưỡng. */
  Pass = "pass",
  /** Điểm dưới ngưỡng. */
  Fail = "fail",
  /** Tiêu chí chưa có ngưỡng riêng, chỉ hiện điểm. */
  Unrated = "unrated",
}
