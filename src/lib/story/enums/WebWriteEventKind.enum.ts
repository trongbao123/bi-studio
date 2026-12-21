/** Loại sự kiện trong nhật ký viết bằng web. */
export enum WebWriteEventKind {
  /** Extension nhận một chương để viết. */
  Claimed = "claimed",
  /** Studio nhận một hồi web viết. */
  PartAccepted = "part-accepted",
  /** Studio từ chối một hồi (không có JSON, quá ngắn…). */
  PartRejected = "part-rejected",
  /** Một web AI hỏng (hết lượt, không thấy nút…), extension chuyển sang web kế. */
  SiteFailed = "site-failed",
  /** Truyện đủ độ dài, đã lưu nháp hoặc xếp dựng. */
  Finished = "finished",
}
