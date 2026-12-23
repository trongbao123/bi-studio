/** Loại nút trong hộp "Việc của bạn". */
export enum OwnerActionKind {
  /** Duyệt và đăng video. */
  Approve = "approve",
  /** Dựng lại video. */
  Rerender = "rerender",
  /** Đăng lại lên YouTube khi lần đăng trước lỗi. */
  Republish = "republish",
  /** Bỏ chờ trình duyệt, cho AI dòng lệnh viết tiêu đề và mô tả. */
  CliText = "cli-text",
  /** Mở một trang (đăng nhập lại, xem lỗi, mở YouTube). */
  Link = "link",
}
