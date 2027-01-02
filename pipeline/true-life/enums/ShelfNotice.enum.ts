/** Tin nhắn cho chủ kênh khi lượt viết không có chuyện nào để viết. */
export enum ShelfNotice {
  /** Có chuyện trên kệ thiếu bài nguồn đã lọc sẵn; danh sách mã chuyện nối sau câu này. */
  MissingSources = "Máy viết chuyện có thật thiếu bài nguồn đã lọc sẵn của chuyện:",
  /** Mọi chuyện đã cất hoặc đã bị bỏ qua. */
  Exhausted = "Kệ chuyện có thật đã hết chuyện để viết.",
}
