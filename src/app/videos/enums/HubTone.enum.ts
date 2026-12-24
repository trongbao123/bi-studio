/** Màu chữ trạng thái; giá trị là `data-tone` trong CSS của trang. */
export enum HubTone {
  /** Chữ thường. */
  Plain = "plain",
  /** Đến lượt chủ kênh. */
  Accent = "acc",
  /** Máy đang chạy. */
  Run = "run",
  /** Lỗi hoặc trễ. */
  Bad = "bad",
  /** Đã xong. */
  Ok = "ok",
}
