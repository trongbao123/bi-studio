/** Cách một lớp hình chuyển động. */
export enum SceneMotionType {
  /** Trượt vào từ độ lệch ban đầu. */
  SLIDE = "truot",
  /** Bay theo cung vào chỗ. */
  ARC = "cung",
  /** Đi theo đường gấp khúc. */
  PATH = "duong",
  /** Nhấp nhô. */
  BOB = "nhun",
  /** Gõ xuống lặp lại. */
  STRIKE = "go",
  /** Quay đều. */
  SPIN = "quay",
  /** Rơi và xoay ra ngoài. */
  TEAR = "xe",
}
