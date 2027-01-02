/** Ảnh bìa đang hiện trên màn hình duyệt. */
export interface ViewedCover {
  /** Id ảnh bìa đang hiện, null khi video chưa có bìa; vắng ở dữ liệu không đi tới nút duyệt. */
  thumbnailId?: number | null;
}
