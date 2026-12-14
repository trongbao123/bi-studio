/** Loại giá trị của một khoá prompt. */
export enum PromptKind {
  /** Template chuỗi, lưu `{ t }`, có thể có biến `{{ten}}`. */
  Text = "t",
  /** Danh sách chuỗi (bộ từ khoá, lexicon, luật), lưu `{ list }`. */
  List = "list",
}
