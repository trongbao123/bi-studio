/** Cỡ khung áp trên ảnh toàn cảnh gốc. */
export enum SceneFraming {
  /** Toàn thân. */
  Full = "full",
  /** Nửa người. */
  Medium = "medium",
  /** Cận mặt. */
  Close = "close",
}

/** Các chuyển động hai chiều runner có thể dựng từ ảnh. */
export enum SceneMotion {
  /** Đứng yên. */
  Still = "still",
  /** Lại gần. */
  Push = "push",
  /** Lùi ra. */
  Pull = "pull",
  /** Nhấc lên. */
  Rise = "rise",
  /** Hạ thấp. */
  Lower = "lower",
}
