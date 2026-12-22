/** Loại ghi chú về lượt viết gần nhất hiện ở đầu cột giữa. */
export enum ChapterProgressNoteKind {
  /** Lượt viết dừng vì lỗi. */
  Failed = "failed",
  /** Lượt viết xong nhưng kèm lý do (dưới ngưỡng, trượt cổng mở đầu) để chủ kênh cân nhắc trước khi duyệt. */
  Finished = "finished",
}
