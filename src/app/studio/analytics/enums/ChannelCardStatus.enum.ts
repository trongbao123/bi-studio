/** Trạng thái của thẻ kênh ở trang Kênh, hiện thành chữ cạnh tên kênh. */
export enum ChannelCardStatus {
  /** Kênh mất kết nối hoặc chưa nối YouTube, cần cấp lại quyền. */
  Offline = "offline",
  /** Kênh chưa có video nào được đăng. */
  NoVideo = "noVideo",
  /** Đang theo dõi, chưa đủ số theo ngày để nói xu hướng. */
  Watching = "watching",
  /** Lượt xem 7 ngày qua cao hơn tuần trước. */
  Rising = "rising",
  /** Lượt xem 7 ngày qua thấp hơn tuần trước. */
  Slowing = "slowing",
}
