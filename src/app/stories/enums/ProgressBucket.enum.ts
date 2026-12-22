/** Năm ô của thanh tiến độ một bộ truyện. */
export enum ProgressBucket {
  /** Đã đăng. */
  Published = "published",
  /** Đang dựng video. */
  Rendering = "rendering",
  /** Chờ chủ kênh duyệt. */
  Review = "review",
  /** Đang viết. */
  Writing = "writing",
  /** Mới có dàn ý. */
  Outline = "outline",
}
