/** Trường công khai có bằng chứng thực tế để kiểm định. */
export enum LifePublicationField {
  /** Tiêu đề video. */
  Title = "title",
  /** Phần dẫn truyện do người viết biên tập. */
  Description = "description",
  /** Chữ của phương án B hoặc chữ được lưu trên ảnh cũ đang chọn. */
  ThumbnailText = "thumbnailText",
  /** Chữ của phương án A khi có bằng chứng thực tế. */
  ThumbnailTextConfront = "thumbnailTextConfront",
  /** Chữ của phương án C khi có bằng chứng thực tế. */
  ThumbnailTextReversal = "thumbnailTextReversal",
  /** Nhãn mốc đo được, tách khỏi phần văn xuôi có thể viết lại. */
  TimestampLabels = "timestampLabels",
}
