/** Số chương chờ duyệt tối đa của một bộ truyện khi không tự duyệt — tránh viết dồn khi chủ kênh chưa kịp đọc. */
export const MAX_PENDING_DRAFT_CHAPTERS = 3;

/** Trạng thái chương đã viết xong, chờ chủ kênh duyệt. */
export const PENDING_DRAFT_CHAPTER_STATUS = "draft" as const;
