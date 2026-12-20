/** Loại sự kiện extension báo về Studio. */
export enum WebArtistEventKind {
  /** Một ảnh vẽ lỗi. */
  Failed = "failed",
  /** ChatGPT báo hết hạn mức vẽ ảnh. */
  Limit = "limit",
}
