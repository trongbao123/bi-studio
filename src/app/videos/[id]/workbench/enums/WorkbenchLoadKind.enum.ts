/** Kết quả tải dữ liệu của trang xưởng. */
export enum WorkbenchLoadKind {
  /** Chưa đăng nhập, không có video, hoặc video Chuyện đời không có trạng thái duyệt. */
  Missing = "missing",
  /** `?v=` hoặc `?asset=` không còn là bản xuất hiện tại. */
  Stale = "stale",
  /** Cần chuyển sang URL có `seg` (từ `?shot=`). */
  Redirect = "redirect",
  /** Đủ dữ liệu để dựng xưởng. */
  Ready = "ready",
}
