/** Tên biến `{{...}}` trong prompt của kênh trinh thám. */
export enum DetectivePromptVar {
  /** Toàn văn kịch bản. */
  Script = "script",
  /** Các từ chưa có cách đọc. */
  Words = "words",
  /** Danh sách nhân vật được dùng. */
  Cast = "cast",
  /** Nền, đồ vật, cảm xúc, dáng trong kho. */
  Vocabulary = "vocabulary",
  /** Các dòng lời đứng trước, chỉ để hiểu. */
  Context = "context",
  /** Các dòng lời phải chia. */
  Lines = "lines",
  /** Tiêu đề các đoạn kèm số thứ tự. */
  Sections = "sections",
  /** Tiêu đề và chữ ảnh bìa cần đối chiếu. */
  Answer = "answer",
  /** Tên sách, tác giả và năm. */
  Book = "book",
  /** Cuốn hẹn cho tập sau. */
  NextBook = "next_book",
  /** Nguyên bản, mỗi đoạn văn mang số thứ tự. */
  Source = "source",
  /** Dàn ý cả tập. */
  Plan = "plan",
  /** Bản trước và lỗi phải sửa; rỗng ở lượt đầu. */
  Feedback = "feedback",
}
