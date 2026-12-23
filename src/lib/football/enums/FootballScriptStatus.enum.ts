/** Kết cục của một lượt biên tập, viết và soát. */
export enum FootballScriptStatus {
  /** Kịch bản đã soát đạt, được dựng. */
  READY = "ready",
  /** Còn dưới số tin tối thiểu sau khi kiểm dẫn chứng. */
  NOT_ENOUGH_NEWS = "not-enough-news",
  /** Còn lỗi sau mọi lượt, không được dựng. */
  REJECTED = "rejected",
}
