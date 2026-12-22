/** Mã dòng phụ của một bước trong dải quy trình; chữ hiển thị nằm ở chapter-flow-text. */
export enum ChapterFlowDetail {
  /** Bước chưa tới. */
  Pending = "pending",
  /** Giờ xong của bước. */
  Stamp = "stamp",
  /** Chờ AI viết. */
  WaitWrite = "wait-write",
  /** Đang viết, kèm hồi và thời gian chạy. */
  Writing = "writing",
  /** Viết lỗi, kèm hồi dừng và thời gian đã chạy. */
  WriteFailed = "write-failed",
  /** Điểm Doctor đạt. */
  DoctorPass = "doctor-pass",
  /** Điểm Doctor cần xem. */
  DoctorLook = "doctor-look",
  /** Điểm Doctor chưa đạt. */
  DoctorFail = "doctor-fail",
  /** Chờ chủ kênh duyệt chương. */
  WaitApprove = "wait-approve",
  /** Bước video xong, không có giờ ghi lại. */
  Done = "done",
  /** Bước video đang chạy. */
  Running = "running",
  /** Đang dựng phim. */
  Rendering = "rendering",
  /** Bước video lỗi. */
  StepError = "step-error",
  /** Video giữ trước khi xuất để sửa kịch bản. */
  HeldForEdit = "held-for-edit",
  /** Video dựng lỗi mà nhật ký không chỉ ra bước. */
  RenderFailed = "render-failed",
  /** QC xong, chờ chủ kênh duyệt video. */
  QcWaiting = "qc-waiting",
  /** QC giữ video lại. */
  QcHeld = "qc-held",
  /** Điểm QC. */
  QcScore = "qc-score",
  /** Đăng YouTube lỗi. */
  PublishFailed = "publish-failed",
  /** Đã đăng. */
  Published = "published",
  /** Đang đăng. */
  Uploading = "uploading",
  /** Chờ đăng. */
  WaitPublish = "wait-publish",
  /** Chữ nguyên văn (dùng khi nguồn đã là chữ). */
  Text = "text",
}
