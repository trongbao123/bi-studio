/** Nguồn quản lý file nền của bản dựng radio. */
export enum RadioClipSource {
  /** Clip thuộc thư viện đã nhập. */
  Library = "library",
  /** Clip tìm thêm qua API Pixabay khi dựng. */
  PixabaySupplement = "pixabay-supplement",
}
