/** Kết quả một lượt soát bìa tập trinh thám; hai giá trị cuối không được ghi vào dấu soát. */
export enum CoverAuditOutcome {
  /** Bìa và tiêu đề cùng đạt. */
  Passed = "passed",
  /** Đã thay bìa mới. */
  Replaced = "replaced",
  /** Vẽ hỏng, còn lượt để thử lại. */
  Failed = "failed",
  /** Máy không tự sửa được, đã nhắn chủ kênh. */
  NeedsOwner = "needs-owner",
  /** Thiếu file đã cất nên không soát được. */
  InsufficientData = "insufficient-data",
  /** Chủ kênh thao tác giữa chừng nên bỏ kết quả. */
  Dropped = "dropped",
  /** Đã soát đúng nội dung này rồi. */
  Skipped = "skipped",
}
