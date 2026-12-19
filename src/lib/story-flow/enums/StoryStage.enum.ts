/** Sáu bước vòng đời một chương, theo thứ tự chủ kênh nhìn thấy. */
export enum StoryStage {
  /** Lên dàn ý. */
  Outline = "outline",
  /** Viết truyện (máy hoặc extension viết bằng web). */
  Write = "write",
  /** Chủ kênh đọc và duyệt truyện. */
  ReviewStory = "review-story",
  /** Máy dựng video: ảnh, giọng, ghép. */
  Render = "render",
  /** QC và chủ kênh duyệt video. */
  ReviewVideo = "review-video",
  /** Đăng lên YouTube. */
  Publish = "publish",
}
