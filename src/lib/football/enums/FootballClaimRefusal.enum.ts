/** Lý do không giữ được một khung. */
export enum FootballClaimRefusal {
  /** Ngoài giờ được bắt đầu của khung. */
  NOT_OPEN = "not_open",
  /** Job khác đang giữ và còn nhịp tim. */
  BUSY = "busy",
  /** Khung đã xong, đã bỏ hoặc đã hết hạn. */
  FINISHED = "finished",
  /** Đã dùng hết số lần thử của bước đang cần. */
  ATTEMPTS_EXHAUSTED = "attempts_exhausted",
  /** Chương của khung đã bị xoá, khung vừa được đóng. */
  EPISODE_GONE = "episode_gone",
  /** Bản ghi của khung bị hỏng. */
  CORRUPT = "corrupt",
  /** Bộ không thuộc kênh bong-da. */
  NOT_FOOTBALL = "not_football",
  /** Bộ đang tắt tự chạy. */
  AUTOPILOT_OFF = "autopilot_off",
}
