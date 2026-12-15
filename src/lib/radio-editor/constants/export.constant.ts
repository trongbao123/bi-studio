/** Khoá vai trong sổ crew_jobs và cổng QC yêu cầu duyệt tay. */
export const RADIO_EXPORT_CONTRACT = {
  /** Các lượt dựng tay xuất hiện dưới vai Film Editor trong Studio. */
  role: "film-editor",
  /** QC máy hoặc biên tập đang giữ bản nguồn. */
  held: "held",
  /** Đánh dấu QC duyệt qua ngưỡng tự đăng. */
  publish: "publish",
  /** Bản xuất của editor luôn chuyển đến chủ kênh trước khi đăng. */
  approval: "approval",
} as const;
