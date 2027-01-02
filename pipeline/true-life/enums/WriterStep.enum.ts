/** Bước đang chạy của một lượt viết, in ra nhật ký khi hỏng. */
export enum WriterStep {
  /** Xét công tắc, video kẹt và giới hạn tập chưa đăng. */
  Check = "kiểm tra trước khi viết",
  /** Đọc sổ nháp và chọn chuyện. */
  Pick = "chọn chuyện",
  /** Đọc bài báo nguồn. */
  Read = "đọc bài nguồn",
  /** Nạp lời nhắc. */
  Prompts = "nạp lời nhắc",
  /** Viết và soát lời kể. */
  Write = "viết lời kể",
  /** Cất chương và video. */
  Store = "cất tập",
  /** Gọi luồng dựng video. */
  Build = "gọi dựng video",
}
