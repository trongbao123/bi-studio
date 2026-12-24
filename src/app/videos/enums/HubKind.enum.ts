/** Bộ lọc loại video; giá trị là tham số `kind` trên địa chỉ. */
export enum HubKind {
  /** Mọi loại. */
  All = "all",
  /** Tập dài. */
  Episode = "episode",
  /** Short cắt cảnh. */
  Short = "short",
  /** Chương nội bộ để ghép tập. */
  Internal = "internal",
}
