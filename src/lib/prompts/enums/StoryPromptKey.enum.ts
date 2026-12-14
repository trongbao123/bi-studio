/** Khoá prompt thuộc nhóm truyện (tiên hiệp, lịch sử, meta-rules); giá trị là tên khoá không kèm tiền tố `prompt:`. */
export enum StoryPromptKey {
  /** Luật không dùng tên nhân vật ở tiêu đề/thumbnail. */
  MetaNoNameRule = "meta.no_name_rule",
  /** Khuôn tiêu đề giật tít. */
  MetaHookTitleRule = "meta.hook_title_rule",
  /** Nhịp mở đầu tập. */
  MetaColdOpenRule = "meta.cold_open_rule",
  /** Luật chữ thumbnail. */
  MetaThumbTextRule = "meta.thumb_text_rule",
}
