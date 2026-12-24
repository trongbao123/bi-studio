/** Năm chặng của một video trên trang Tình trạng, theo thứ tự làm. */
export enum MonitorStage {
  /** Tiêu đề và mô tả. */
  Title = 0,
  /** Giọng đọc. */
  Voice = 1,
  /** Vẽ ảnh. */
  Art = 2,
  /** Dựng video. */
  Video = 3,
  /** Đăng YouTube. */
  Publish = 4,
}
