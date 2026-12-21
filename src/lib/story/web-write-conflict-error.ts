/** Chương không còn nhận truyện viết bằng web: đang bị khoá viết lại tuổi già hoặc đã có truyện từ nơi khác. */
export class WebWriteConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebWriteConflictError";
  }
}
