/** Kết cục của một lượt `footballauto`. */
export enum FootballAutoOutcome {
  /** Không có khung nào để làm. */
  IDLE = "idle",
  /** Studio đang tạm ngưng AI. */
  PAUSED = "paused",
  /** Kho prompt bóng đá thiếu hoặc sai. */
  PROMPTS_MISSING = "prompts_missing",
  /** Bỏ khung vì thiếu tin. */
  SKIPPED = "skipped",
  /** Kịch bản còn lỗi, không dựng. */
  REJECTED = "rejected",
  /** Video trượt kiểm tra, không vào hàng duyệt. */
  QC_FAILED = "qc_failed",
  /** Mất quyền ghi khung: job khác giữ hoặc khung đã quá hạn. */
  LOST = "lost",
  /** Video đang chờ chủ kênh duyệt. */
  AWAITING_APPROVAL = "awaiting_approval",
}
