/** Tab trạng thái của trang Video; giá trị là tham số `loc` trên địa chỉ. */
export enum HubTab {
  /** Cần làm — mặc định. */
  Todo = "todo",
  /** Chờ chủ kênh. */
  Review = "review",
  /** Máy đang dựng. */
  Running = "running",
  /** Chờ đăng. */
  Ready = "ready",
  /** Đã đăng. */
  Published = "published",
  /** Lỗi. */
  Failed = "failed",
  /** Tất cả. */
  All = "all",
}
