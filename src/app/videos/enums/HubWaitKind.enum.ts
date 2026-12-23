/** Việc video đang chờ trình duyệt của chủ kênh. */
export enum HubWaitKind {
  /** Chờ vẽ ảnh. */
  Art = "art",
  /** Chờ tiêu đề, mô tả, thẻ. */
  Text = "text",
}
