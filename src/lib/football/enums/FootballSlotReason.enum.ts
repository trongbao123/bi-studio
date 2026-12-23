/** Lý do lúc này không có khung để làm. */
export enum FootballSlotReason {
  /** Chưa tới mốc khung trong ngày. */
  BEFORE_SLOT = "before_slot",
  /** Khung còn hạn nhưng không đủ thời gian dựng. */
  TOO_LATE = "too_late",
  /** Khung gần nhất đã hết hạn. */
  SLOT_EXPIRED = "slot_expired",
}
