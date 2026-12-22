/** Nơi một bước của dải quy trình dẫn tới khi bấm. */
export enum ChapterFlowTargetKind {
  /** Chế độ Thẻ của cột giữa. */
  Cards = "cards",
  /** Tab Công cụ của cột phải. */
  WriteTab = "write-tab",
  /** Tab Góp ý và Doctor của cột phải. */
  DoctorTab = "doctor-tab",
  /** Chế độ Đọc của cột giữa. */
  ReadView = "read-view",
  /** Trang video của chương. */
  Video = "video",
  /** Trang ngoài, mở tab mới. */
  External = "external",
  /** Không bấm được. */
  None = "none",
}
