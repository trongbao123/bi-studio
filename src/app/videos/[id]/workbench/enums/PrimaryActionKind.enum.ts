/** Loại nút chính nổi ở thanh trên của xưởng. */
export enum PrimaryActionKind {
  /** Xuất video để áp dụng chỉnh sửa. */
  Export = "export",
  /** Duyệt hoặc đăng đúng bản xuất đang xem (Chuyện đời). */
  Review = "review",
  /** Nút chính của hộp Việc của bạn. */
  Owner = "owner",
  /** Không có việc nào cần nút chính. */
  None = "none",
}
