/** Khoá prompt thuộc nhóm truyện (tiên hiệp, lịch sử, meta-rules); giá trị là tên khoá không kèm tiền tố `prompt:`. */
export enum StoryPromptKey {
  /** Chỉ dẫn viết lại một câu lời kể radio. */
  RadioLineEditor = "story.radio_line_editor",
  /** Luật không dùng tên nhân vật ở tiêu đề/thumbnail. */
  MetaNoNameRule = "meta.no_name_rule",
  /** Khuôn tiêu đề giật tít. */
  MetaHookTitleRule = "meta.hook_title_rule",
  /** Nhịp mở đầu tập. */
  MetaColdOpenRule = "meta.cold_open_rule",
  /** Luật chữ thumbnail. */
  MetaThumbTextRule = "meta.thumb_text_rule",
  /** Luật 300 từ đầu chương tiên hiệp. */
  XianxiaOpeningRules = "xianxia.opening_rules",
  /** Giọng kể ngôi thứ nhất. */
  XianxiaFirstPersonStyle = "xianxia.first_person_style",
  /** Luật tập 1 (giờ đầu). */
  XianxiaFirstHourRules = "xianxia.first_hour_rules",
  /** System prompt người viết truyện tiên hiệp. */
  XianxiaWriterSystem = "xianxia.writer_system",
  /** Khung cấu trúc truyện hit. */
  XianxiaHitFormula = "xianxia.hit_formula",
  /** Prompt thiết kế story bible truyện tiên hiệp. */
  XianxiaBiblePrompt = "xianxia.bible_prompt",
  /** Prompt dàn ý các chương tiên hiệp (kèm khối xu hướng ghép ở code). */
  XianxiaOutlinePrompt = "xianxia.outline_prompt",
  /** Đoạn xu hướng khán giả lồng vào cuối dàn ý. */
  XianxiaOutlineTrends = "xianxia.outline_trends",
  /** Khối luật tập 1 cho các chương giờ đầu. */
  XianxiaFirstHourBlock = "xianxia.first_hour_block",
  /** Dòng chương mở đầu tập. */
  XianxiaOpenerLine = "xianxia.opener_line",
  /** Câu chia cảnh chương dài. */
  XianxiaScenesLong = "xianxia.scenes_long",
  /** Câu chia cảnh chương ngắn. */
  XianxiaScenesShort = "xianxia.scenes_short",
  /** Giọng văn mặc định của bộ truyện tiên hiệp. */
  XianxiaDefaultStyle = "xianxia.default_style",
  /** System prompt chương tiên hiệp. */
  XianxiaChapterSystem = "xianxia.chapter_system",
  /** Prompt viết chương tiên hiệp. */
  XianxiaChapterPrompt = "xianxia.chapter_prompt",
  /** Dòng độ dài chương ngắn. */
  XianxiaLengthShort = "xianxia.length_short",
  /** Dòng độ dài chương dài. */
  XianxiaLengthLong = "xianxia.length_long",
  /** Dặn viết nhiều lượt cho lượt đầu chương dài. */
  XianxiaLengthPartial = "xianxia.length_partial",
  /** Nhiệm vụ viết tiếp khi chương còn nhiều. */
  XianxiaContinueMore = "xianxia.continue_more",
  /** Nhiệm vụ viết tiếp lượt cuối chương. */
  XianxiaContinueFinish = "xianxia.continue_finish",
  /** Prompt viết tiếp chương tiên hiệp. */
  XianxiaContinuePrompt = "xianxia.continue_prompt",
  /** Prompt viết tiếp truyện chuyện đời. */
  StoryContinueLife = "story.continue_life",
  /** Prompt viết tiếp kịch bản lịch sử. */
  HistoryContinuePrompt = "history.continue_prompt",
  /** System prompt tóm tắt chương. */
  StorySummarySystem = "story.summary_system",
  /** Prompt tóm tắt chương. */
  StorySummaryPrompt = "story.summary_prompt",
  /** Bối cảnh chung của prompt: bible và diễn biến đã viết. */
  StoryContext = "story.context",
  /** Dòng tóm tắt một chương đã viết. */
  StoryContextRecalledLine = "story.context_recalled_line",
  /** Dòng báo chưa có chương nào. */
  StoryContextEmpty = "story.context_empty",
  /** Vai biên tập viên chấm mở đầu chương tiên hiệp. */
  XianxiaEditorRole = "xianxia.editor_role",
  /** Prompt chấm đoạn mở đầu theo luật đánh số. */
  StoryReviewPrompt = "story.review_prompt",
  /** Khối tiêu đề video trong prompt chấm mở đầu. */
  StoryReviewTitleBlock = "story.review_title_block",
  /** Prompt viết lại riêng đoạn mở đầu. */
  StoryRewritePrompt = "story.rewrite_prompt",
  /** System prompt viết lại mở đầu kèm chuẩn văn phong. */
  StoryRewriteSystem = "story.rewrite_system",
  /** System prompt Critic chấm cả kịch bản. */
  StoryCriticSystem = "story.critic_system",
  /** Prompt Critic: luật đánh số và đoạn đánh số. */
  StoryCriticPrompt = "story.critic_prompt",
  /** System prompt Script Editor sửa đoạn theo góp ý. */
  StoryReviseSystem = "story.revise_system",
  /** Prompt Script Editor: các đoạn bị chê kèm góp ý. */
  StoryRevisePrompt = "story.revise_prompt",
  /** Khối chuẩn văn phong chuyện đời trong prompt sửa đoạn. */
  StoryReviseStyleBlock = "story.revise_style_block",
  /** Từ khoá ASCII đề tài nhạy cảm, khớp theo ranh giới từ. */
  HistorySensitiveAscii = "history.sensitive_ascii",
  /** Danh sách đề tài khởi đầu kênh lịch sử, mỗi mục `tiêu đề | bài wiki | gợi ý mở đầu`. */
  HistoryPilotTopics = "history.pilot_topics",
  /** Từ khoá tiếng Việt đề tài nhạy cảm (so trên chuỗi còn dấu). */
  HistorySensitiveKeywords = "history.sensitive_keywords",
  /** Luật không hư cấu của kịch bản lịch sử. */
  HistoryNoFictionRules = "history.no_fiction_rules",
  /** Giọng người dẫn kênh lịch sử. */
  HistoryStyle = "history.style",
  /** Tiền đề bộ lịch sử. */
  HistoryPremise = "history.premise",
  /** Story bible kênh lịch sử. */
  HistoryBible = "history.bible",
  /** Đoạn mẫu giọng kể kênh lịch sử. */
  HistoryExemplar = "history.exemplar",
  /** Luật 300 từ đầu kịch bản lịch sử. */
  HistoryOpeningRules = "history.opening_rules",
  /** Vai biên tập viên chấm mở đầu kịch bản lịch sử. */
  HistoryEditorRole = "history.editor_role",
  /** Ba hồi của kịch bản lịch sử. */
  HistoryActs = "history.acts",
  /** System prompt người viết kịch bản lịch sử (luật không hư cấu và giọng mẫu ghép từ kho). */
  HistoryWriterSystem = "history.writer_system",
  /** Prompt lượt đầu kịch bản lịch sử: đề tài, hồ sơ, các hồi. */
  HistoryChapterPrompt = "history.chapter_prompt",
  /** Nhiệm vụ lượt viết tiếp CUỐI kịch bản lịch sử. */
  HistoryContinueFinal = "history.continue_final",
  /** Nhiệm vụ lượt viết tiếp giữa kịch bản lịch sử. */
  HistoryContinuePart = "history.continue_part",
  /** Câu dặn chung cho mọi lượt viết tiếp. */
  HistoryContinueCommon = "history.continue_common",
  /** Prompt đề xuất đề tài lịch sử mới. */
  HistoryOutlinePrompt = "history.outline_prompt",
  /** Mục luật hệ thống ghi vào bible (mở bằng mốc). */
  XianxiaSystemSection = "xianxia.system_section",
  /** Giọng văn bộ truyện hệ thống. */
  XianxiaSystemStyle = "xianxia.system_style",
  /** Ý tưởng mô-típ trùng sinh. */
  XianxiaTropeTrungsinh = "xianxia.trope_trungsinh",
  /** Ý tưởng mô-típ xuyên không. */
  XianxiaTropeXuyenkhong = "xianxia.trope_xuyenkhong",
  /** Ý tưởng mô-típ hệ thống. */
  XianxiaTropeHethong = "xianxia.trope_hethong",
  /** Ý tưởng mô-típ giấu nghề. */
  XianxiaTropeGiaunghe = "xianxia.trope_giaunghe",
  /** Tên nguồn tra cứu không được xuất hiện trong lời kể. */
  HistoryReferenceMentions = "history.reference_mentions",
  /** System prompt soát sự thật kịch bản lịch sử. */
  HistoryFactCheckSystem = "history.fact_check_system",
  /** Prompt soát sự thật: hồ sơ và kịch bản. */
  HistoryFactCheckPrompt = "history.fact_check_prompt",
  /** System prompt đạo diễn dựng phim lịch sử. */
  HistoryStoryboardSystem = "history.storyboard_system",
  /** Prompt đạo diễn: kịch bản đánh số, hồ sơ, luật chia cảnh. */
  HistoryStoryboardPrompt = "history.storyboard_prompt",
  /** Khối đề tài video đặt đầu prompt đạo diễn. */
  HistoryStoryboardTopicBlock = "history.storyboard_topic_block",
  /** Yêu cầu sửa của kiểm duyệt ghép vào prompt đạo diễn. */
  HistoryStoryboardQcNote = "history.storyboard_qc_note",
  /** Mô tả trường tiêu đề của schema SEO lịch sử. */
  HistoryMetaTitleDesc = "history.meta_title_desc",
  /** Mô tả trường mô tả của schema SEO lịch sử. */
  HistoryMetaDescriptionDesc = "history.meta_description_desc",
  /** Mô tả trường tag của schema SEO lịch sử. */
  HistoryMetaTagsDesc = "history.meta_tags_desc",
  /** Mô tả trường chữ thumbnail của schema SEO lịch sử. */
  HistoryMetaThumbnailDesc = "history.meta_thumbnail_desc",
  /** System prompt SEO kênh lịch sử. */
  HistoryMetaSystem = "history.meta_system",
  /** Prompt vẽ ảnh dự phòng cho thumbnail lịch sử. */
  HistoryThumbnailFallback = "history.thumbnail_fallback",
  /** Ngữ cảnh phong cách kênh lịch sử cho QC AI. */
  HistoryQcContext = "history.qc_context",
  /** System prompt lượt đầu kịch bản lịch sử: luật người viết cộng giọng kênh. */
  HistoryChapterSystem = "history.chapter_system",
  /** Mô tả trường tiêu đề của schema sửa SEO. */
  MetaFixSchemaTitle = "meta.fix_schema_title",
  /** Mô tả trường mô tả của schema sửa SEO. */
  MetaFixSchemaDescription = "meta.fix_schema_description",
  /** Mô tả trường tag của schema sửa SEO. */
  MetaFixSchemaTags = "meta.fix_schema_tags",
  /** Mô tả trường tiêu đề Short của schema sửa SEO. */
  MetaFixSchemaShortTitle = "meta.fix_schema_short_title",
  /** Mô tả trường mô tả Short của schema sửa SEO. */
  MetaFixSchemaShortDescription = "meta.fix_schema_short_description",
}
