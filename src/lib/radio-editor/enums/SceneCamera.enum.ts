/** Cỡ khung áp trên ảnh toàn cảnh gốc. */
export enum SceneFraming {
  /** Toàn thân. */
  Full = "Toàn thân",
  /** Nửa người. */
  Medium = "Nửa người",
  /** Cận mặt. */
  Close = "Cận mặt",
}

/** Các chuyển động hai chiều runner có thể dựng từ ảnh. */
export enum SceneMotion {
  /** Đứng yên. */
  Still = "Đứng yên",
  /** Lại gần. */
  Push = "Lại gần",
  /** Lùi ra. */
  Pull = "Lùi ra",
  /** Nhấc lên. */
  Rise = "Nhấc lên",
  /** Hạ thấp. */
  Lower = "Hạ thấp",
}
