/** Kết quả một lượt gọi AI. */
export enum AiCallOutcome {
  /** Gọi xong, có kết quả. */
  Ok = "ok",
  /** Lỗi thật (mạng, đầu ra sai, hết giờ). */
  Failed = "failed",
  /** Chạm giới hạn gói của nhà cung cấp. */
  Quota = "quota",
}
