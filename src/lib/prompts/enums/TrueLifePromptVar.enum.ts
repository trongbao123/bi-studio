/** Biến điền vào lời nhắc chuyện có thật. */
export enum TrueLifePromptVar {
  /** Tên và tóm tắt chuyện đang kể. */
  Story = "story",
  /** Các đoạn trích bài báo. */
  Source = "source",
  /** Lỗi cần sửa ở bản trước. */
  Feedback = "feedback",
  /** Dàn ý đã lập. */
  Plan = "plan",
  /** Lời đọc cần soát. */
  Script = "script",
  /** Các phần viết ngay trước đó. */
  Context = "context",
  /** Yêu cầu riêng của lô đang viết. */
  Lines = "lines",
}
