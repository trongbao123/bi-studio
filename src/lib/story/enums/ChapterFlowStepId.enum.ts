/** Mã chín bước của dải quy trình chương; mã cũng là neo trên trang video. */
export enum ChapterFlowStepId {
  /** Dàn ý. */
  Outline = "outline",
  /** Viết chương. */
  Write = "write",
  /** Script Doctor chấm. */
  Doctor = "doctor",
  /** Chủ kênh duyệt chương. */
  Approve = "approve",
  /** Giọng đọc. */
  Voice = "voice",
  /** Ảnh cảnh. */
  Images = "images",
  /** Dựng phim. */
  Render = "render",
  /** Kiểm tra chất lượng video. */
  Qc = "qc",
  /** Đăng YouTube. */
  Publish = "publish",
}
