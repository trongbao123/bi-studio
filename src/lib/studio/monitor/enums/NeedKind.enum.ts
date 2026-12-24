/** Việc chủ kênh phải làm khi video đứng chờ. */
export enum NeedKind {
  /** Mở Chrome có extension. */
  Chrome = "chrome",
  /** Một ảnh vẽ lỗi nhiều lần. */
  ImageFailing = "image-failing",
  /** ChatGPT báo hết lượt vẽ. */
  ChatLimit = "chat-limit",
}
