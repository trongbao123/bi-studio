/** Loại cảnh báo trên trang Hôm nay, theo thứ tự ưu tiên. */
export enum AlertId {
  /** Số liệu YouTube chưa cập nhật. */
  StaleSnapshot = "stale-snapshot",
  /** Kênh cần kết nối lại. */
  Reconnect = "reconnect",
  /** Hết lượt vẽ ảnh. */
  ImageQuota = "image-quota",
  /** Nguồn AI hết lượt. */
  AiSource = "ai-source",
  /** Kaggle GPU sắp hết giờ. */
  Kaggle = "kaggle",
  /** vidIQ sắp hết lượt. */
  Vidiq = "vidiq",
}
