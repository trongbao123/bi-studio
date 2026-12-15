/** Routed AI job used to summarize a completed chapter. */
export const CHAPTER_SUMMARY_AI_JOB = "summary" as const;
/** Summaries use the inexpensive text route. */
export const CHAPTER_SUMMARY_AI_TIER = "cheap" as const;
/** Writing step that grades and finalizes the completed chapter. */
export const CHAPTER_FINISH_WRITE_MODE = "finish" as const;
