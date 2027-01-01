/** Khoá prompt của kênh trinh thám; giá trị là tên khoá không kèm tiền tố `prompt:`. */
export enum DetectivePromptKey {
  /** Vai và luật chung của đạo diễn hình. */
  System = "detective.system",
  /** Phiên âm tên nước ngoài. */
  Names = "detective.names",
  /** Đặt dàn vai của vụ án. */
  Cast = "detective.cast",
  /** Chia lời thành cảnh. */
  Scenes = "detective.scenes",
  /** Tiêu đề, mô tả, thẻ và chữ ảnh bìa. */
  Copy = "detective.copy",
  /** Đối chiếu tiêu đề và ảnh bìa với nhau và với kịch bản. */
  CoverReview = "detective.cover_review",
}
