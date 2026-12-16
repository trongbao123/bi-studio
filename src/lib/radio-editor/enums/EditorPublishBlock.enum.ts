/** Lý do nút duyệt/đăng của Xưởng phim bị khoá. */
export enum EditorPublishBlock {
  /** Video đã đăng lên YouTube. */
  Published = "published",
  /** Video đang tải lên YouTube. */
  Uploading = "uploading",
  /** Video đã hẹn giờ đăng. */
  Scheduled = "scheduled",
  /** Chưa có file long.mp4. */
  NoExport = "no-export",
  /** Có lượt xuất đang chờ hoặc đang chạy. */
  Exporting = "exporting",
  /** Còn chỉnh sửa chưa nằm trong bản xuất. */
  Unexported = "unexported",
  /** Còn nháp ở màn cũ cho đúng bản xuất đang xem. */
  LegacyDraft = "legacy-draft",
  /** Bản ready nhưng còn cờ chờ duyệt của Xưởng phim. */
  ApprovalPending = "approval-pending",
  /** Video chưa ở trạng thái duyệt hay đăng được. */
  NotReviewable = "not-reviewable",
  /** QC chưa đạt hoặc chưa chấm đúng bản đang xem. */
  QcNotPassed = "qc-not-passed",
  /** Video đang giữ để viết lại. */
  SlimRewriting = "slim-rewriting",
  /** Chương hoặc bản gộp đang bị giữ ở luồng viết lại cho người lớn tuổi. */
  ElderHold = "elder-hold",
}
