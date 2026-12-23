/** Loại đoạn kịch bản, để bước dựng chia cảnh. */
export enum ScriptSegmentKind {
  /** Tiêu đề bản tin; chỉ dùng khi soát, không phải đoạn lời đọc. */
  TITLE = "tieu-de",
  /** Lời mở đầu. */
  OPENING = "mo-dau",
  /** Một tin. */
  STORY = "tin",
  /** Điểm kết quả Ngoại hạng Anh. */
  RESULTS = "ket-qua",
  /** Điểm lịch Ngoại hạng Anh. */
  FIXTURES = "lich-dau",
  /** Lời kết. */
  CLOSING = "ket",
}
