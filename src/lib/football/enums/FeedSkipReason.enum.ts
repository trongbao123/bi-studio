/** Lý do bỏ một bài trong feed. */
export enum FeedSkipReason {
  /** Ngày đăng thiếu hoặc không đọc được. */
  BAD_DATE = "bad-date",
  /** Ngày đăng ở tương lai. */
  FUTURE_DATE = "future-date",
  /** Link không thuộc tên miền cho phép. */
  BAD_LINK = "bad-link",
  /** Không phải tin bóng đá. */
  NOT_FOOTBALL = "not-football",
}
