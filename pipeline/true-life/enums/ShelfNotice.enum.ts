/** Tin nhắn cho chủ kênh khi lượt viết không có chuyện nào để viết. */
export enum ShelfNotice {
  /** Còn chuyện trên kệ nhưng không chuyện nào đọc được đủ bài. */
  Unreadable = "Máy viết chuyện có thật chưa đọc được đủ bài của chuyện nào trên kệ, xem nhật ký trên GitHub.",
  /** Mọi chuyện đã cất hoặc đã bị bỏ qua. */
  Exhausted = "Kệ chuyện có thật đã hết chuyện để viết.",
}
