/** Lý do một bài trong cửa sổ không vào tin nào. */
export enum DropReason {
  /** Feed đóng dấu giờ theo lô và trang bài không cho ngày thật. */
  UNDATED = "ESPN: không đọc được ngày thật của trang",
  /** Ngày thật của trang nằm ngoài cửa sổ. */
  REDATED = "ngày thật của trang ngoài cửa sổ",
  /** Trùng đường dẫn hoặc gần trùng tít với tin đã đưa. */
  TOLD = "đã đưa ở bản trước",
  /** Không đem ra làm hài. */
  SENSITIVE = "tập hài: nội dung nhạy cảm",
}
