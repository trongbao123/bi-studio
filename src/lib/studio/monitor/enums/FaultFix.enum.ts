/** Nút sửa duy nhất của một mục hỏng thật. */
export enum FaultFix {
  /** Xếp hàng dựng lại. */
  Rerender = "rerender",
  /** Đăng lại bản đã dựng. */
  Republish = "republish",
  /** Kết nối lại kênh YouTube. */
  ReconnectYoutube = "reconnect-youtube",
  /** Đăng nhập lại AI trong Cài đặt AI. */
  SignInAi = "sign-in-ai",
  /** Mở video để xem, khi không có nút sửa nào an toàn. */
  OpenVideo = "open-video",
}
