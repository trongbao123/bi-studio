/** Loại tin báo cho chủ kênh về một tập trinh thám. */
export enum NoticeKind {
  /** Tập đã dựng xong và chờ duyệt. */
  Finished = "finished",
  /** Dựng hỏng sau khi hết lượt thử. */
  Failed = "failed",
  /** Bìa vừa được vẽ lại. */
  CoverChanged = "cover_changed",
  /** Bìa vẫn lệch, máy không tự sửa được nữa. */
  CoverNeedsOwner = "cover_needs_owner",
  /** Lượt soát chê tiêu đề, máy không tự đổi tiêu đề. */
  TitleNeedsOwner = "title_needs_owner",
}
