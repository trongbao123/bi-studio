/** Khoá prompt thuộc nhóm pipeline (meta tiêu đề/mô tả/tag, ảnh, thumbnail, i2v, lịch sử); giá trị là tên khoá không kèm tiền tố `prompt:`. */
export enum PipelinePromptKey {
  /** Kiểu vẽ chung (donghua 3D) nối vào prompt ảnh tiên hiệp. */
  ImageArtStyle = "image.art_style",
  /** Mô tả trường tiêu đề của meta tiên hiệp. */
  MetaSchemaTitle = "meta.schema_title",
  /** Mô tả trường phương án tiêu đề của meta tiên hiệp. */
  MetaSchemaTitleAlts = "meta.schema_title_alts",
  /** Mô tả trường mô tả video của meta tiên hiệp. */
  MetaSchemaDescription = "meta.schema_description",
  /** Mô tả trường tag của meta tiên hiệp. */
  MetaSchemaTags = "meta.schema_tags",
  /** Mô tả trường tiêu đề Short của meta tiên hiệp. */
  MetaSchemaShortTitle = "meta.schema_short_title",
  /** Mô tả trường mô tả Short của meta tiên hiệp. */
  MetaSchemaShortDescription = "meta.schema_short_description",
  /** Mô tả trường lời đọc Short của meta tiên hiệp. */
  MetaSchemaShortScript = "meta.schema_short_script",
  /** Mô tả trường chữ thumbnail của meta tiên hiệp. */
  MetaSchemaThumbText = "meta.schema_thumb_text",
  /** Mô tả trường prompt ảnh thumbnail của meta tiên hiệp. */
  ImageSchemaThumbPrompt = "image.schema_thumb_prompt",
  /** Mô tả trường ngoại hình nhân vật của meta tiên hiệp. */
  MetaSchemaCharacterLook = "meta.schema_character_look",
  /** Mô tả trường tiêu đề của meta chuyện đời. */
  MetaLifeSchemaTitle = "meta.life_schema_title",
  /** Mô tả trường mô tả video của meta chuyện đời. */
  MetaLifeSchemaDescription = "meta.life_schema_description",
  /** Mô tả trường phương án tiêu đề của meta chuyện đời. */
  MetaLifeSchemaTitleAlts = "meta.life_schema_title_alts",
  /** Mô tả trường tag của meta chuyện đời. */
  MetaLifeSchemaTags = "meta.life_schema_tags",
  /** Mô tả trường tiêu đề Short của meta chuyện đời. */
  MetaLifeSchemaShortTitle = "meta.life_schema_short_title",
  /** Mô tả trường lời đọc Short của meta chuyện đời. */
  MetaLifeSchemaShortScript = "meta.life_schema_short_script",
  /** Mô tả trường chữ thumbnail phương án B của meta chuyện đời. */
  MetaLifeSchemaThumbTextB = "meta.life_schema_thumb_text_b",
  /** Mô tả trường chữ thumbnail phương án A của meta chuyện đời. */
  MetaLifeSchemaThumbTextA = "meta.life_schema_thumb_text_a",
  /** Mô tả trường chữ thumbnail phương án C của meta chuyện đời. */
  MetaLifeSchemaThumbTextC = "meta.life_schema_thumb_text_c",
  /** Mô tả trường ngoại hình nhân vật của meta chuyện đời. */
  MetaLifeSchemaCharacterLook = "meta.life_schema_character_look",
  /** Khối từ khoá vidIQ nối vào prompt meta. */
  MetaSeoBlock = "meta.seo_block",
  /** Đầu khối xu hướng ngách trong prompt meta. */
  MetaTrendHead = "meta.trend_head",
  /** Nhãn dòng mẫu tiêu đề trong khối xu hướng. */
  MetaTrendTitleLabel = "meta.trend_title_label",
  /** Nhãn dòng mẫu thumbnail trong khối xu hướng. */
  MetaTrendThumbLabel = "meta.trend_thumb_label",
  /** Prompt người dùng gửi AI sinh meta chuyện đời. */
  MetaLifeUser = "meta.life_user",
  /** System prompt sinh meta tiên hiệp. */
  MetaSystemXianxia = "meta.system_xianxia",
  /** Prompt người dùng gửi AI sinh meta tiên hiệp. */
  MetaXianxiaUser = "meta.xianxia_user",
  /** Lưu ý sinh lại khi chữ thumbnail có số không khớp. */
  MetaThumbNumberNote = "meta.thumb_number_note",
  /** Lưu ý sinh lại khi chữ thumbnail nhắc vai vế ngoài lời hứa. */
  MetaThumbPromiseNote = "meta.thumb_promise_note",
  /** System prompt viết prompt ảnh cho tiên hiệp. */
  ImageScenesSystem = "image.scenes_system",
  /** Prompt người dùng nhờ AI viết prompt ảnh từng cảnh. */
  ImageScenesUser = "image.scenes_user",
  /** Cụm kiểu cảnh hành động nối vào prompt ảnh tiên hiệp. */
  ImageSceneActionStyle = "image.scene_action_style",
  /** System prompt mô tả ngoại hình nhân vật chính. */
  ImageLookSystem = "image.look_system",
  /** Prompt người dùng nhờ AI mô tả ngoại hình nhân vật chính. */
  ImageLookUser = "image.look_user",
  /** Mô tả trường ngoại hình trong schema mô tả nhân vật. */
  ImageLookField = "image.look_field",
  /** Luật ngoại hình nhân vật tiên hiệp (cổ trang, không hiện đại). */
  ImageLookXianxiaRule = "image.look_xianxia_rule",
  /** Prompt ảnh mẫu nam chính (toàn thân, nền trơn). */
  ImageHeroPrompt = "image.hero_prompt",
  /** Cảnh nền an toàn khi prompt bị chặn kiểm duyệt. */
  ImageSafeScene = "image.safe_scene",
  /** Kiểu vẽ sprite quân đội (cắt giấy, nền trắng). */
  ImageSpriteStyle = "image.sprite_style",
  /** Chủ thể sprite loại infantry. */
  ImageSpriteSubjectInfantry = "image.sprite_subject_infantry",
  /** Chủ thể sprite loại cavalry. */
  ImageSpriteSubjectCavalry = "image.sprite_subject_cavalry",
  /** Chủ thể sprite loại elephant. */
  ImageSpriteSubjectElephant = "image.sprite_subject_elephant",
  /** Chủ thể sprite loại general. */
  ImageSpriteSubjectGeneral = "image.sprite_subject_general",
  /** Chủ thể sprite loại ship. */
  ImageSpriteSubjectShip = "image.sprite_subject_ship",
  /** Chủ thể sprite loại cannon. */
  ImageSpriteSubjectCannon = "image.sprite_subject_cannon",
  /** Prompt vẽ một sprite: kiểu, chủ thể, thời kỳ, phe. */
  ImageSpritePrompt = "image.sprite_prompt",
  /** Đuôi ràng buộc an toàn nối vào prompt ảnh bản dịu. */
  ImageSoftenPrompt = "image.soften_prompt",
  /** Gợi ý khung hình thumbnail phương án A. */
  ImageThumbStyleA = "image.thumb_style_a",
  /** Gợi ý khung hình thumbnail phương án B. */
  ImageThumbStyleB = "image.thumb_style_b",
  /** Gợi ý khung hình thumbnail phương án C. */
  ImageThumbStyleC = "image.thumb_style_c",
  /** Negative prompt chuyển động gửi kèm manifest i2v. */
  ImageMotionNegative = "image.motion_negative",
  /** Đuôi prompt chuyển động i2v. */
  ImageMotionSuffix = "image.motion_suffix",
  /** Đuôi prompt kiểu hành động của i2v-sweep. */
  ImageSweepActionSuffix = "image.sweep_action_suffix",
  /** Đuôi negative kiểu hành động của i2v-sweep. */
  ImageSweepActionNegativeTail = "image.sweep_action_negative_tail",
  /** Mô tả trường tiêu đề meta video gộp. */
  MetaCompileSchemaTitle = "meta.compile_schema_title",
  /** Mô tả trường phương án tiêu đề video gộp. */
  MetaCompileSchemaTitleAlts = "meta.compile_schema_title_alts",
  /** Mô tả trường mô tả video gộp. */
  MetaCompileSchemaDescription = "meta.compile_schema_description",
  /** Mô tả trường tag video gộp. */
  MetaCompileSchemaTags = "meta.compile_schema_tags",
  /** Mô tả trường chữ thumbnail video gộp. */
  MetaCompileSchemaThumbText = "meta.compile_schema_thumb_text",
  /** Mô tả trường prompt ảnh thumbnail video gộp. */
  ImageCompileSchemaThumbPrompt = "image.compile_schema_thumb_prompt",
  /** Mô tả trường ngoại hình nhân vật video gộp. */
  MetaCompileSchemaCharacterLook = "meta.compile_schema_character_look",
  /** System prompt sinh meta video gộp. */
  MetaCompileSystem = "meta.compile_system",
  /** Prompt người dùng sinh meta video gộp. */
  MetaCompileUser = "meta.compile_user",
  /** Khối từ khoá vidIQ nối vào prompt meta video gộp. */
  MetaCompileSeoBlock = "meta.compile_seo_block",
  /** Khối từ khoá vidIQ nối vào prompt meta tập. */
  MetaEpisodeSeoBlock = "meta.episode_seo_block",
  /** System prompt sinh meta tập. */
  MetaEpisodeSystem = "meta.episode_system",
  /** Prompt người dùng sinh meta tập. */
  MetaEpisodeUser = "meta.episode_user",
  /** Mô tả trường tiêu đề meta tập. */
  MetaEpisodeSchemaTitle = "meta.episode_schema_title",
  /** Mô tả trường phương án tiêu đề meta tập. */
  MetaEpisodeSchemaTitleAlts = "meta.episode_schema_title_alts",
  /** Mô tả trường mô tả video tập. */
  MetaEpisodeSchemaDescription = "meta.episode_schema_description",
  /** Mô tả trường tag video tập. */
  MetaEpisodeSchemaTags = "meta.episode_schema_tags",
  /** Mô tả trường chữ thumbnail tập. */
  MetaEpisodeSchemaThumbText = "meta.episode_schema_thumb_text",
  /** Mô tả trường prompt ảnh thumbnail B của tập. */
  ImageEpisodeSchemaThumbPromptB = "image.episode_schema_thumb_prompt_b",
  /** Mô tả trường prompt ảnh thumbnail A của tập. */
  ImageEpisodeSchemaThumbPromptA = "image.episode_schema_thumb_prompt_a",
  /** Mô tả trường prompt ảnh thumbnail C của tập. */
  ImageEpisodeSchemaThumbPromptC = "image.episode_schema_thumb_prompt_c",
  /** Mô tả trường ngoại hình nhân vật của tập. */
  MetaEpisodeSchemaCharacterLook = "meta.episode_schema_character_look",
  /** Mô tả trường tiêu đề Short của tập. */
  MetaEpisodeSchemaShortTitle = "meta.episode_schema_short_title",
  /** Mô tả trường mô tả Short của tập. */
  MetaEpisodeSchemaShortDescription = "meta.episode_schema_short_description",
  /** Mô tả trường lời đọc mở đầu tập. */
  MetaEpisodeSchemaColdOpen = "meta.episode_schema_cold_open",
  /** Mô tả trường chữ hook đầu video tập. */
  MetaEpisodeSchemaHookText = "meta.episode_schema_hook_text",
  /** Mô tả trường lời đọc Short của tập. */
  MetaEpisodeSchemaShortScript = "meta.episode_schema_short_script",
  /** Mô tả trường chữ thumbnail khi làm lại thumbnail. */
  MetaRethumbSchemaThumbText = "meta.rethumb_schema_thumb_text",
  /** Mô tả trường prompt ảnh phương án A khi làm lại thumbnail. */
  ImageRethumbSchemaA = "image.rethumb_schema_a",
  /** Mô tả trường prompt ảnh phương án B khi làm lại thumbnail. */
  ImageRethumbSchemaB = "image.rethumb_schema_b",
  /** Mô tả trường prompt ảnh phương án C khi làm lại thumbnail. */
  ImageRethumbSchemaC = "image.rethumb_schema_c",
  /** System prompt làm lại thumbnail. */
  MetaRethumbSystem = "meta.rethumb_system",
  /** Prompt người dùng làm lại thumbnail. */
  MetaRethumbUser = "meta.rethumb_user",
  /** Mô tả trường lời đọc Short cắt cảnh. */
  MetaClipSchemaShortScript = "meta.clip_schema_short_script",
  /** Mô tả trường chữ hook Short cắt cảnh. */
  MetaClipSchemaHook = "meta.clip_schema_hook",
  /** Mô tả trường phương án tiêu đề Short cắt cảnh. */
  MetaClipSchemaTitleOptions = "meta.clip_schema_title_options",
  /** Mô tả trường mô tả Short cắt cảnh. */
  MetaClipSchemaDescription = "meta.clip_schema_description",
  /** Mô tả trường ngoại hình nhân vật Short cắt cảnh. */
  MetaClipSchemaCharacterLook = "meta.clip_schema_character_look",
  /** System prompt viết kịch bản Short cắt cảnh. */
  MetaClipSystem = "meta.clip_system",
  /** Prompt người dùng viết kịch bản Short cắt cảnh. */
  MetaClipUser = "meta.clip_user",
  /** Từ khoá mặc định khi chưa có từ khoá người xem. */
  MetaClipKeywordsFallback = "meta.clip_keywords_fallback",
  /** Mô tả trường lời đọc Short bù cho tập. */
  MetaShortBackfillSchemaScript = "meta.short_backfill_schema_script",
  /** Mô tả trường chữ hook Short bù cho tập. */
  MetaShortBackfillSchemaHook = "meta.short_backfill_schema_hook",
  /** Mô tả trường ngoại hình nhân vật Short bù cho tập. */
  MetaShortBackfillSchemaLook = "meta.short_backfill_schema_look",
  /** System prompt viết kịch bản Short bù cho tập. */
  MetaShortBackfillSystem = "meta.short_backfill_system",
  /** Prompt người dùng viết kịch bản Short bù cho tập. */
  MetaShortBackfillUser = "meta.short_backfill_user",
  /** Chuyển động chung an toàn khi AI không viết được. */
  ImageMotionFallback = "image.motion_fallback",
  /** System prompt viết prompt chuyển động i2v. */
  ImageMotionSystem = "image.motion_system",
  /** Phần đầu prompt người dùng viết prompt chuyển động i2v (trước danh sách cảnh). */
  ImageMotionUser = "image.motion_user",
  /** Chuyển động mẫu cho CLI i2v-sweep. */
  ImageSweepSampleMotion = "image.sweep_sample_motion",
  /** Chuyển động mẫu thứ nhất cho CLI kaggle-test. */
  ImageModelSampleMotionA = "image.model_sample_motion_a",
  /** Chuyển động mẫu thứ hai cho CLI kaggle-test. */
  ImageModelSampleMotionB = "image.model_sample_motion_b",
  /** Câu bắt buộc ảnh thể hiện đúng chủ thể của lời đọc cảnh. */
  ImageHistoryArtScene = "image.history_art_scene",
  /** Prompt vẽ tranh minh hoạ lịch sử (bối cảnh bắt buộc, phong cách khắc gỗ). */
  ImageHistoryArtPrompt = "image.history_art_prompt",
  /** Dòng nhắc nhân vật đã xuất hiện ở các đoạn trước. */
  MetaVoiceCastKnown = "meta.voice_cast_known",
  /** System prompt đạo diễn giọng đọc cho truyện chuyện đời. */
  MetaVoiceCastSystem = "meta.voice_cast_system",
  /** Prompt người dùng chia truyện thành lượt đọc phân vai. */
  MetaVoiceCastUser = "meta.voice_cast_user",
  /** System prompt đặt tên mục lục YouTube. */
  MetaHeadingsSystem = "meta.headings_system",
  /** Prompt người dùng đặt tên mục lục cho các đoạn. */
  MetaHeadingsUser = "meta.headings_user",
  /** System prompt chọn đoạn trailer từ phụ đề. */
  MetaCompanionSystem = "meta.companion_system",
  /** System prompt tìm cảnh cần chỉnh theo ghi chú chủ kênh. */
  MetaOwnerReturnSystem = "meta.owner_return_system",
  /** System prompt chọn câu thoại mở phim ở giây đầu. */
  MetaHookLineSystem = "meta.hook_line_system",
  /** Vai chuyên gia tóm tắt xu hướng của kênh chuyện đời. */
  MetaTrendsExpertLife = "meta.trends_expert_life",
  /** Vai chuyên gia tóm tắt xu hướng của kênh lịch sử. */
  MetaTrendsExpertHistory = "meta.trends_expert_history",
  /** System prompt tóm tắt xu hướng vidIQ thành insight. */
  MetaTrendsSystem = "meta.trends_system",
  /** Prompt người dùng tóm tắt xu hướng vidIQ thành insight. */
  MetaTrendsUser = "meta.trends_user",
  /** System prompt chống chỉ dẫn độc trong phụ đề video tham khảo. */
  MetaReferenceSystem = "meta.reference_system",
  /** Prompt người dùng phân loại định dạng video tham khảo. */
  MetaReferenceFormatUser = "meta.reference_format_user",
  /** Prompt người dùng phân tích video tham khảo. */
  MetaReferenceAnalysisUser = "meta.reference_analysis_user",
  /** Ngữ cảnh phong cách kênh chuyện đời đưa QC AI. */
  MetaLifeQcContext = "meta.life_qc_context",
  /** Mô tả trường chữ thumbnail phương án B khi làm lại thumbnail chuyện đời. */
  MetaLifeRethumbThumbTextB = "meta.life_rethumb_thumb_text_b",
  /** Mô tả trường chữ thumbnail phương án A khi làm lại thumbnail chuyện đời. */
  MetaLifeRethumbThumbTextA = "meta.life_rethumb_thumb_text_a",
  /** Mô tả trường chữ thumbnail phương án C khi làm lại thumbnail chuyện đời. */
  MetaLifeRethumbThumbTextC = "meta.life_rethumb_thumb_text_c",
  /** Mô tả trường ngoại hình nhân vật khi làm lại thumbnail chuyện đời. */
  MetaLifeRethumbCharacterLook = "meta.life_rethumb_character_look",
  /** Từ khoá gốc cho truyện huyền huyễn. */
  MetaSeedsHuyenHuyen = "meta.seeds_huyen_huyen",
  /** Từ khoá gốc cho truyện ma đạo. */
  MetaSeedsMaDao = "meta.seeds_ma_dao",
  /** Từ khoá gốc mặc định cho truyện tiên hiệp. */
  MetaSeedsTienHiep = "meta.seeds_tien_hiep",
}
