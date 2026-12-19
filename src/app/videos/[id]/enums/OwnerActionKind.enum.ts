/** Loại nút trong hộp "Việc của bạn". */
export enum OwnerActionKind {
  /** Duyệt và đăng video. */
  Approve = "approve",
  /** Dựng lại video. */
  Rerender = "rerender",
  /** Đăng lại lên YouTube khi lần đăng trước lỗi. */
  Republish = "republish",
  /** Mở một trang (đăng nhập lại, xem lỗi, mở YouTube). */
  Link = "link",
}
