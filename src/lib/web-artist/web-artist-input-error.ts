/** Lỗi đầu vào của hàng vẽ kèm mã HTTP để route trả đúng. */
export class WebArtistInputError extends Error {
  /** Mã HTTP route cần trả. */
  readonly status: number;

  /**
   * @param status - mã HTTP
   * @param message - thông điệp lỗi
   */
  constructor(status: number, message: string) {
    super(message);
    this.name = "WebArtistInputError";
    this.status = status;
  }
}
