/** Trạng thái một khung phát, lưu trong app_settings. */
export enum FootballEditionStatus {
  /** Đã có job giữ, chưa gom xong tin. */
  CLAIMED = "claimed",
  /** Đã gom và lưu tin. */
  COLLECTED = "collected",
  /** Đã có một chương và một video; job đang hoặc chờ dựng. */
  SCRIPTED = "scripted",
  /** Dựng xong. */
  DONE = "done",
  /** Bỏ khung, thường vì thiếu tin. */
  SKIPPED = "skipped",
  /** Quá hạn dựng mà chưa xong. */
  EXPIRED = "expired",
  /** Lượt vừa rồi hỏng; còn lượt thì được giữ lại ngay. */
  FAILED = "failed",
}
