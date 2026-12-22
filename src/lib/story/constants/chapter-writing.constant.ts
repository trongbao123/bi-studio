/** Routed AI job used to summarize a completed chapter. */
export const CHAPTER_SUMMARY_AI_JOB = "summary" as const;
/** Summaries use the inexpensive text route. */
export const CHAPTER_SUMMARY_AI_TIER = "cheap" as const;
/** Writing step that grades and finalizes the completed chapter. */
export const CHAPTER_FINISH_WRITE_MODE = "finish" as const;

/** Số chương chờ duyệt tối đa của một bộ truyện khi không tự duyệt — tránh viết dồn khi chủ kênh chưa kịp đọc. */
export const MAX_PENDING_DRAFT_CHAPTERS = 3;
