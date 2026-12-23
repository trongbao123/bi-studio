/** Lượt soát xếp một câu vào loại nào. */
export enum SentenceKind {
  /** Câu nêu dữ kiện, phải dẫn chứng. */
  FACT = "du-kien",
  /** Lời chào, chuyển đoạn, cảm thán; không nêu dữ kiện. */
  LEAD = "loi-dan",
}
