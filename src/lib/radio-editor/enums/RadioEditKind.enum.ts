/** Loại thay đổi được lưu và phát lại khi dựng video radio. */
export enum RadioEditKind {
  /** Chỉnh khung hình và chuyển động cho cảnh. */
  Camera = "camera",
  /** Chọn nền từ thư viện. */
  Clip = "clip",
  /** Đổi chữ hiển thị. */
  Caption = "caption",
  /** Sửa lời đọc của câu và yêu cầu TTS. */
  Speech = "speech",
  /** Chọn ảnh người kể đã có trong Release. */
  Portrait = "portrait",
  /** Yêu cầu runner vẽ lại người kể. */
  Redraw = "redraw",
}
