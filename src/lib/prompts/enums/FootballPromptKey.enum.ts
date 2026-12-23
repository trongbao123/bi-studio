/** Khoá prompt của kênh bóng đá; giá trị là tên khoá không kèm tiền tố `prompt:`. */
export enum FootballPromptKey {
  /** Chỉ dẫn hệ thống của lượt biên tập chọn tin. */
  EditorialSystem = "football.editorial_system",
  /** Prompt biên tập kèm khối dữ liệu báo. */
  EditorialPrompt = "football.editorial_prompt",
  /** Giọng và luật của người viết bản tin. */
  WriterSystem = "football.writer_system",
  /** Prompt viết kịch bản. */
  WriterPrompt = "football.writer_prompt",
  /** Prompt viết lại một đoạn. */
  SegmentPrompt = "football.segment_prompt",
  /** Trọng tâm bản sáng. */
  EmphasisMorning = "football.emphasis_morning",
  /** Trọng tâm bản tối. */
  EmphasisEvening = "football.emphasis_evening",
  /** Chỉ dẫn hệ thống của lượt soát sự thật. */
  FactCheckSystem = "football.fact_check_system",
  /** Prompt soát sự thật. */
  FactCheckPrompt = "football.fact_check_prompt",
  /** Cụm từ lời đọc không được nói ra. */
  BannedMentions = "football.banned_mentions",
}
