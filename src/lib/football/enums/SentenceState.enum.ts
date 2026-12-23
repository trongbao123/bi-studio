/** Kết luận của code cho một câu sau lượt soát. */
export enum SentenceState {
  /** Được đi tiếp. */
  PROVEN = "dat",
  /** Lượt soát báo sai: áp câu sửa rồi soát lại. */
  PATCH = "va",
  /** Code chưa tin: giữ nguyên câu và hỏi lại. */
  DOUBT = "nghi",
}
