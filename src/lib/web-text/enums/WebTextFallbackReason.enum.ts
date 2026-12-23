/** Vì sao việc chữ lùi về AI dòng lệnh. */
export enum WebTextFallbackReason {
  /** Chờ quá hạn. */
  Timeout = "timeout",
  /** Chạm trần số câu trả lời. */
  TurnCap = "turn-cap",
  /** Chủ kênh bấm. */
  Owner = "owner",
  /** Dựng lại câu trả lời bị lỗi. */
  Error = "error",
}
