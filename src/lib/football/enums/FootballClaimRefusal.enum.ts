/** Lý do không giữ được một khung. */
export enum FootballClaimRefusal {
  /** Ngoài giờ được bắt đầu của khung. */
  NOT_OPEN = "not_open",
  /** Job khác đang giữ và còn nhịp tim. */
  BUSY = "busy",
  /** Khung đã xong, đã bỏ hoặc đã hết hạn. */
  FINISHED = "finished",
  /** Đã dùng hết số lần thử. */
  ATTEMPTS_EXHAUSTED = "attempts_exhausted",
}
