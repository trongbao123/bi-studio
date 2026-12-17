/** Khoá prompt thuộc nhóm chuyện đời; giá trị là tên khoá không kèm tiền tố `prompt:`. */
export enum LifePromptKey {
  /** Shared elder audience contract. */
  ElderRule = "life.elder_rule",
  /** Bound narrator profile. */
  ElderProfile = "life.elder_profile",
  /** Optional priority title frame. */
  ElderTitleRule = "life.elder_title_rule",
  /** Replanning source request. */
  ElderRewritePrompt = "life.elder_rewrite_prompt",

  /** Cụm bị AI chép nguyên văn từ ví dụ, cấm trong mọi truyện. */
  BannedPhrases = "life.banned_phrases",
  /** Cụm sến/sáo trong thân truyện. */
  ClichePhrases = "life.cliche_phrases",
  /** Cụm chỉ cấm ở phần mở đầu. */
  OpeningBannedPhrases = "life.opening_banned_phrases",
  /** Đồ vật dùng quá nhiều làm bí mật trung tâm. */
  OverusedObjects = "life.overused_objects",
  /** Danh từ đồ vật hay làm trung tâm truyện. */
  ObjectNouns = "life.object_nouns",
  /** Lỗi máy: mở đầu có cụm bị cấm. */
  IssueBannedPhrase = "life.issue_banned_phrase",
  /** Lỗi máy: mở đầu tự giới thiệu tuổi/tên. */
  IssueOpeningIntro = "life.issue_opening_intro",
  /** Lỗi máy: câu mở đầu trùng cụm với truyện trước. */
  IssueOpeningOverlap = "life.issue_opening_overlap",
  /** Lỗi máy: đoạn kết trùng cụm với truyện gần đây. */
  IssueClosingOverlap = "life.issue_closing_overlap",
  /** Dòng khối KHÔNG DÙNG LẠI về mô-típ lặp. */
  AvoidMotifLine = "life.avoid_motif_line",
  /** Dòng đầu khối KHÔNG DÙNG LẠI. */
  AvoidHeader = "life.avoid_header",
  /** Dòng đồ vật trung tâm đã dùng trong khối KHÔNG DÙNG LẠI. */
  AvoidObjectsLine = "life.avoid_objects_line",
  /** Dòng tên nhân vật đã dùng trong khối KHÔNG DÙNG LẠI. */
  AvoidNamesLine = "life.avoid_names_line",
  /** Dòng tiêu đề danh sách câu mở đầu đã dùng. */
  AvoidOpeningsHeader = "life.avoid_openings_header",
  /** Dòng luật chống rập khuôn: cụm bị cấm. */
  AntiTemplateBannedLine = "life.anti_template_banned_line",
  /** Dòng luật chống rập khuôn: đồ vật dùng quá nhiều. */
  AntiTemplateObjectsLine = "life.anti_template_objects_line",
  /** Dòng luật chống rập khuôn: tự nghĩ câu chữ riêng. */
  AntiTemplateFreeLine = "life.anti_template_free_line",
  /** Luật người kể của dàn ý chuyện đời. */
  NarratorRoleRule = "life.narrator_role_rule",
  /** Gợi ý ngắn cho từng điều về người gây xung đột. */
  ConflictHints = "life.conflict_hints",
  /** Nhãn các cơ chế cao trào luân phiên. */
  ClimaxLabels = "life.climax_labels",
  /** Nhãn các nhóm nội dung. */
  GroupLabels = "life.group_labels",
  /** Đề tài của từng nhóm nội dung. */
  GroupThemes = "life.group_themes",
  /** Nhãn các mô-típ cấm hoặc hạn chế. */
  TropeLabels = "life.trope_labels",
  /** Từ khoá nhận ra từng mô-típ, nối bằng dấu gạch đứng. */
  TropeCues = "life.trope_cues",
  /** Cụm nhận ra truyện dựa vào bí mật qua di vật. */
  RelicCues = "life.relic_cues",
  /** Hành trình cảm xúc của người nghe. */
  EmotionArc = "life.emotion_arc",
  /** Danh sách mô-típ hạn chế nêu trong luật. */
  TropeList = "life.trope_list",
  /** Luật bản sắc và hành trình cảm xúc. */
  IdentityRule = "life.identity_rule",
  /** Luật nhân vật chính chủ động. */
  ProtagonistRule = "life.protagonist_rule",
  /** Luật người gây xung đột. */
  ConflictRule = "life.conflict_rule",
  /** Luật đối đầu và leo thang. */
  EscalationRule = "life.escalation_rule",
  /** Luật kiểm soát mô-típ lặp và đa dạng cơ chế cao trào. */
  MotifRule = "life.motif_rule",
  /** Luật đa dạng nhóm nội dung giữa các truyện. */
  GroupRule = "life.group_rule",
  /** Bộ chuẩn văn phong đầy đủ cho Writer và Doctor. */
  StyleMaster = "life.style_master",
  /** Bộ chuẩn văn phong rút gọn kèm ví dụ trái ngược. */
  StyleCompact = "life.style_compact",
  /** Tên 5 hồi của truyện dài. */
  ActNames = "life.act_names",
  /** Khung nhịp từng hồi. */
  ActBriefs = "life.act_briefs",
  /** Nhãn các lỗi loại ngay của Script Doctor. */
  DisqualifierLabels = "life.disqualifier_labels",
  /** Các kiểu kết truyện xoay vòng. */
  Endings = "life.endings",
  /** Luật lời mời bình luận cuối truyện. */
  EndingCtaRule = "life.ending_cta_rule",
  /** Luật phần mở đầu thân truyện. */
  OpeningRules = "life.opening_rules",
  /** Tiền tố luật mở đầu trong luật Critic. */
  ScriptRuleOpening = "life.script_rule_opening",
  /** Luật Critic về thân truyện. */
  ScriptRuleBody = "life.script_rule_body",
  /** Luật Critic về kết truyện. */
  ScriptRuleEnding = "life.script_rule_ending",
  /** Luật Critic về ngôi kể. */
  ScriptRuleNarrator = "life.script_rule_narrator",
  /** Vai biên tập viên chấm phần mở đầu. */
  OpeningEditor = "life.opening_editor",
  /** Yêu cầu nhịp dựng cảnh. */
  PacingScene = "life.pacing_scene",
  /** Yêu cầu kết trả lời lời hứa. */
  PacingEnding = "life.pacing_ending",
  /** Yêu cầu lời mời ở lại, đăng ký. */
  PacingSubscribe = "life.pacing_subscribe",
  /** System prompt Writer chuyện đời. */
  WriterSystem = "life.writer_system",
  /** Dòng lập kế hoạch khi chưa có hồ sơ. */
  SelfPlanLine = "life.self_plan_line",
  /** Dòng kế hoạch khi đã có hồ sơ. */
  BiblePlanLine = "life.bible_plan_line",
  /** Luật Writer về cảnh lời hứa. */
  PromiseWriterRule = "life.promise_writer_rule",
  /** Khối hồ sơ truyện trong prompt Writer. */
  BibleBlock = "life.bible_block",
  /** Prompt viết truyện chuyện đời. */
  ChapterPrompt = "life.chapter_prompt",
  /** Câu chung của lượt viết tiếp. */
  ContinueCommon = "life.continue_common",
  /** Yêu cầu lượt viết tiếp cuối cùng. */
  ContinueFinal = "life.continue_final",
  /** Yêu cầu lượt viết tiếp giữa truyện. */
  ContinueMiddle = "life.continue_middle",
  /** Gợi ý giá trị dòng chữ thumbnail trong dàn ý. */
  ThumbLineHint = "life.thumb_line_hint",
  /** Prompt nghĩ truyện mới cho chuyện đời. */
  OutlinePrompt = "life.outline_prompt",
  /** Giọng văn mặc định của kênh chuyện đời. */
  VoiceStyleLine = "life.voice_style_line",
  /** Mô tả giọng đọc. */
  TtsVoiceStyle = "life.tts_voice_style",
  /** Mô tả giọng người kể cho TTS. */
  NarratorStyle = "life.narrator_style",
  /** Định hướng kênh chuyện đời. */
  SeriesBible = "life.series_bible",
  /** Tiền đề kênh chuyện đời. */
  SeriesPremise = "life.series_premise",
  /** Phong cách ảnh minh hoạ chuyện đời. */
  ArtStyle = "life.art_style",
  /** System prompt meta YouTube chuyện đời. */
  MetaSystem = "life.meta_system",
  /** Luật trang phục ảnh chuyện đời. */
  LookRule = "life.look_rule",
  /** System prompt viết prompt ảnh chuyện đời. */
  ScenesSystem = "life.scenes_system",
  /** Từ khoá gốc nghiên cứu vidIQ. */
  Seeds = "life.seeds",
  /** Khuôn dàn ý truyện thử nghiệm. */
  PilotOutline = "life.pilot_outline",
  /** Tiêu đề 10 truyện thử nghiệm. */
  PilotTitles = "life.pilot_titles",
  /** Cảm xúc chính của 10 truyện thử nghiệm. */
  PilotEmotions = "life.pilot_emotions",
  /** Cốt truyện 10 truyện thử nghiệm. */
  PilotPlots = "life.pilot_plots",
  /** Từ khoá tiêu đề báo người kể là nữ. */
  FemaleTitleCues = "life.voice_female_title_cues",
  /** Từ khoá tiêu đề báo người kể là nam. */
  MaleTitleCues = "life.voice_male_title_cues",
  /** Cụm trong thân truyện báo người kể là nữ. */
  FemaleBodyCues = "life.voice_female_body_cues",
  /** Cụm trong thân truyện báo người kể là nam. */
  MaleBodyCues = "life.voice_male_body_cues",
  /** Khuôn tiêu đề kênh chuyện đời. */
  TitleRule = "life.title_rule",
  /** Mẫu regex nhận ra tiêu đề lộ kết quả. */
  TitleOutcomePatterns = "life.title_outcome_patterns",
  /** Mẫu regex nhận ra tiêu đề lấy bệnh tật làm vế đầu. */
  TitleMedicalPattern = "life.title_medical_pattern",
  /** Mẫu regex nhận ra tiêu đề kết bằng câu hỏi đồ vật. */
  TitleObjectTailPattern = "life.title_object_tail_pattern",
  /** Luật chữ thumbnail chuyện đời. */
  ThumbTextRule = "life.thumb_text_rule",
  /** Luật chọn nhân vật cho 3 prompt ảnh thumbnail. */
  ThumbCastRule = "life.thumb_cast_rule",
  /** Mô tả trường nhân vật trong schema meta thumbnail. */
  ThumbCastField = "life.thumb_cast_field",
  /** Mô tả prompt ảnh thumbnail phương án A. */
  ThumbPromptA = "life.thumb_prompt_a",
  /** Mô tả prompt ảnh thumbnail phương án B. */
  ThumbPromptB = "life.thumb_prompt_b",
  /** Mô tả prompt ảnh thumbnail phương án C. */
  ThumbPromptC = "life.thumb_prompt_c",
  /** Đơn vị đi liền sau số trên thumbnail. */
  ThumbNumberUnits = "life.thumb_number_units",
  /** Gợi ý khung hình thumbnail phương án A. */
  ThumbStyleA = "life.thumb_style_a",
  /** Gợi ý khung hình thumbnail phương án B. */
  ThumbStyleB = "life.thumb_style_b",
  /** Gợi ý khung hình thumbnail phương án C. */
  ThumbStyleC = "life.thumb_style_c",
  /** System prompt lệnh lifethumbs. */
  ThumbRequestSystem = "life.thumb_request_system",
  /** Prompt lệnh lifethumbs. */
  ThumbRequestPrompt = "life.thumb_request_prompt",
  /** Vai vế ghép hai từ. */
  RoleCompound = "life.role_compound",
  /** Vai vế đơn. */
  RoleSingle = "life.role_single",
  /** Từ ghép giống vai vế nhưng không chỉ người. */
  RoleNonPairs = "life.role_non_pairs",
  /** Cách gọi khác của cùng một vai, dạng `gọi=chuẩn`. */
  RoleSynonyms = "life.role_synonyms",
  /** Cách gọi tắt của vai ghép, dạng `vai=tắt1|tắt2`. */
  RoleShortForms = "life.role_short_forms",
  /** Dòng đầu khối LỜI HỨA ĐÃ KHOÁ. */
  PromiseBlockHead = "life.promise_block_head",
  /** Dòng tiêu đề video trong khối lời hứa. */
  PromiseBlockTitle = "life.promise_block_title",
  /** Dòng cảnh tiêu đề hứa trong khối lời hứa. */
  PromiseBlockScene = "life.promise_block_scene",
  /** Dòng vai vế trong khối lời hứa. */
  PromiseBlockRoles = "life.promise_block_roles",
  /** Dòng chữ thumbnail đã chốt trong khối lời hứa. */
  PromiseBlockThumb = "life.promise_block_thumb",
  /** Nhãn các nhóm mô-típ trùng lặp. */
  MotifLabels = "life.motif_labels",
  /** Từ khoá đồng nghĩa của từng nhóm mô-típ, nối bằng dấu gạch đứng. */
  MotifCues = "life.motif_cues",
  /** Khối số liệu khán giả cho prompt nghĩ đề tài. */
  AudienceBlock = "life.audience_block",
  /** System prompt tác giả sửa toàn truyện theo phản biện Doctor. */
  RevisionSystem = "life.revision_system",
  /** Prompt sửa toàn truyện theo danh sách việc phải sửa. */
  RevisionPrompt = "life.revision_prompt",
  /** System prompt tác giả viết lại hồi yếu nhất. */
  RewriteActSystem = "life.rewrite_act_system",
  /** Prompt lượt 2 của Architect: dựng hồ sơ truyện theo hướng đã chọn. */
  BiblePrompt = "life.bible_prompt",
  /** Dòng tên truyện trong ngữ cảnh Architect. */
  ArchitectCtxStory = "life.architect_ctx_story",
  /** Khối dàn ý chủ kênh trong ngữ cảnh Architect. */
  ArchitectCtxOutline = "life.architect_ctx_outline",
  /** Dòng kiểu kết trong ngữ cảnh Architect. */
  ArchitectCtxEnding = "life.architect_ctx_ending",
  /** Dòng người kể trong ngữ cảnh Architect. */
  ArchitectCtxNarrator = "life.architect_ctx_narrator",
  /** Khối định hướng sáng tác trong ngữ cảnh Architect. */
  ArchitectCtxDirection = "life.architect_ctx_direction",
  /** Khối khung 5 hồi trong ngữ cảnh Architect. */
  ArchitectCtxActs = "life.architect_ctx_acts",
  /** Khối bản học cấu trúc trong ngữ cảnh Architect. */
  ArchitectCtxReference = "life.architect_ctx_reference",
  /** Khối mô-típ cấm trong ngữ cảnh Architect. */
  ArchitectCtxTropes = "life.architect_ctx_tropes",
  /** System prompt Story Architect. */
  ArchitectSystem = "life.architect_system",
  /** Prompt lượt 1 của Architect: 5 phương án cốt truyện. */
  DirectionsPrompt = "life.directions_prompt",
  /** System prompt Outline Doctor. */
  OutlineDoctorSystem = "life.outline_doctor_system",
  /** Prompt Outline Doctor chấm hồ sơ truyện. */
  OutlineDoctorPrompt = "life.outline_doctor_prompt",
  /** Việc phải sửa khi hồ sơ dính lỗi loại ngay. */
  OutlineDisqualifiedTask = "life.outline_disqualified_task",
  /** Prompt Architect sửa hồ sơ theo nhận xét Outline Doctor. */
  OutlineRevisionPrompt = "life.outline_revision_prompt",
  /** Tiêu chí chấm của 7 trục Script/Outline Doctor. */
  DoctorCriteria = "life.doctor_criteria",
  /** Ghi chú khi truyện chưa có hồ sơ. */
  DoctorNoBibleNote = "life.doctor_no_bible_note",
  /** System prompt Script Doctor. */
  DoctorSystem = "life.doctor_system",
  /** Danh sách điều Doctor phải phát hiện. */
  DoctorDetects = "life.doctor_detects",
  /** Khối hồ sơ trong prompt Script Doctor. */
  DoctorBibleSection = "life.doctor_bible_section",
  /** Prompt Script Doctor chấm cả kịch bản. */
  DoctorPrompt = "life.doctor_prompt",
  /** Góp ý máy cho đoạn có cụm sáo. */
  DoctorClicheNote = "life.doctor_cliche_note",
  /** Lý do trừ điểm khi dính lỗi loại ngay. */
  DoctorDisqualifiedReason = "life.doctor_disqualified_reason",
  /** Loại móc câu trong 30 giây đầu của truyện tham khảo. */
  ReferenceHookTypes = "life.reference_hook_types",
  /** Kiểu kết của truyện tham khảo. */
  ReferenceEndingStyles = "life.reference_ending_styles",
  /** Ngôi kể của truyện tham khảo. */
  ReferenceVoices = "life.reference_voices",
  /** Mô tả trường ghi chú móc câu cho AI phân tích. */
  ReferenceHookNoteDescription = "life.reference_hook_note_description",
  /** System prompt đạo diễn kiêm biên tập hình ảnh. */
  DirectorSystem = "life.director_system",
  /** Prompt đạo diễn: chia truyện thành cảnh. */
  DirectorPrompt = "life.director_prompt",
  /** Dòng đầu khối LUÂN PHIÊN. */
  RotationHeader = "life.rotation_header",
  /** Dòng cơ chế cao trào của truyện liền trước. */
  RotationLastClimax = "life.rotation_last_climax",
  /** Dòng nhóm nội dung của truyện liền trước. */
  RotationLastGroup = "life.rotation_last_group",
  /** Dòng cơ chế đã dùng gần đây. */
  RotationUsedClimax = "life.rotation_used_climax",
  /** Dòng nhóm đã dùng gần đây. */
  RotationUsedGroups = "life.rotation_used_groups",
  /** Luật xen kẽ cho cặp truyện liền nhau trong lứa. */
  RotationPairRule = "life.rotation_pair_rule",
  /** Lỗi lứa dàn ý: thiếu dòng bắt buộc. */
  RotationIssueMissing = "life.rotation_issue_missing",
  /** Lỗi lứa dàn ý: lặp cơ chế của truyện liền trước. */
  RotationIssueSameClimax = "life.rotation_issue_same_climax",
  /** Lỗi lứa dàn ý: lặp nhóm của truyện liền trước. */
  RotationIssueSameGroup = "life.rotation_issue_same_group",
  /** Lỗi lứa dàn ý: trùng mô-típ đã lặp quá tay. */
  RotationIssueMotif = "life.rotation_issue_motif",
  /** Lỗi lứa dàn ý: quá nhiều truyện dùng bí mật qua di vật. */
  RotationIssueRelic = "life.rotation_issue_relic",
  /** Lỗi lứa dàn ý: nhóm ưu tiên lệch quá xa tỷ lệ. */
  RotationIssuePriority = "life.rotation_issue_priority",
  /** Lỗi C1: đầu video chưa có thoại/xung đột. */
  TeaserIssueHook = "life.teaser_issue_hook",
  /** Lỗi C2: đầu thân chưa có biến cố. */
  TeaserIssueBodyEvent = "life.teaser_issue_body_event",
  /** Lỗi C3: câu nối xưng tôi nhưng truyện ngôi thứ ba. */
  TeaserIssueStrayFirstPerson = "life.teaser_issue_stray_first_person",
  /** Lỗi C3: câu nối thiếu tôi nhưng truyện ngôi tôi. */
  TeaserIssueMissingFirstPerson = "life.teaser_issue_missing_first_person",
  /** Lỗi C3: độ dài câu nối ngoài khoảng. */
  TeaserIssueBridgeLength = "life.teaser_issue_bridge_length",
  /** Lỗi C3: câu nối thiếu mốc dẫn về đầu truyện. */
  TeaserIssueBridgeAnchor = "life.teaser_issue_bridge_anchor",
  /** Lỗi C3: câu nối chưa quay về đầu truyện. */
  TeaserIssueBridgeReturn = "life.teaser_issue_bridge_return",
  /** Lỗi C3: câu nối chứa thoại. */
  TeaserIssueBridgeDialogue = "life.teaser_issue_bridge_dialogue",
  /** Lỗi C4: teaser không có trong thân. */
  TeaserIssueAbsent = "life.teaser_issue_absent",
  /** Lỗi C4: teaser nằm quá sớm trong thân. */
  TeaserIssueTooEarly = "life.teaser_issue_too_early",
  /** Lỗi C4: teaser không nhắc vai vế của lời hứa. */
  TeaserIssueRole = "life.teaser_issue_role",
  /** Lỗi: đoạn đầu chưa có teaser đúng độ dài. */
  TeaserIssueLeadLength = "life.teaser_issue_lead_length",
  /** Lỗi: teaser và câu nối dài quá mức đọc được. */
  TeaserIssueLeadOver = "life.teaser_issue_lead_over",
  /** Từ xung đột nhận ra ở 300 ký tự đầu video và đầu thân (C1, C2). */
  TeaserConflictTerms = "life.teaser_conflict_terms",
  /** Từ báo biến cố/bước ngoặt ở đoạn đầu thân (C2). */
  TeaserTurnTerms = "life.teaser_turn_terms",
  /** Cụm mốc thời gian của câu nối (C3). */
  BridgeTimeTerms = "life.bridge_time_terms",
  /** Cụm nhân quả/dẫn ngược về đầu truyện trong câu nối (C3). */
  BridgeCauseTerms = "life.bridge_cause_terms",
  /** Từ nối/hư từ bỏ qua khi so câu nối với đầu thân. */
  BridgeStopWords = "life.bridge_stop_words",
  /** Cảnh đã hứa đến quá muộn. */
  OpeningIssuePromise = "life.opening_issue_promise",
  /** Cụm từ bị chép lại từ thân. */
  OpeningIssueOverlap = "life.opening_issue_overlap",
  /** Câu xưng tên nhắc lại xung đột người dẫn vừa kể. */
  OpeningIssueRecap = "life.opening_issue_recap",
  /** Bản đọc lại thay đổi nội dung của phần thân nguồn. */
  ReadAloudIssueFacts = "life.read_aloud_issue_facts",
  /** Thiếu ranh giới để tách phần đầu thân. */
  ReadAloudIssueBoundary = "life.read_aloud_issue_boundary",
  /** Một mốc thời gian xuất hiện quá nhiều lần ở phần nghe đầu. */
  OpeningIssueRepeatedTime = "life.opening_issue_repeated_time",
  /** Thiếu lời thoại có nguồn. */
  TrailerIssueDialogue = "life.trailer_issue_dialogue",
  /** Câu đầu kể lại khoảng thời gian. */
  TrailerIssueRetrospective = "life.trailer_issue_retrospective",
  /** Câu hỏi mời đánh giá đạo đức. */
  TrailerIssueOpinion = "life.trailer_issue_opinion",
  /** Phần mở gọi quá nhiều tên người. */
  TrailerIssueNames = "life.trailer_issue_names",
  /** Lời thoại đầu cảnh đối đầu thiếu nguồn. */
  OpeningIssueMidScene = "life.opening_issue_mid_scene",
  /** Mốc giờ của hành động chưa được xác nhận. */
  OpeningIssueClock = "life.opening_issue_clock",
  /** Kiểu thoại gắt thiếu câu thoại ở đầu truyện. */
  OpeningIssueRivalQuote = "life.opening_issue_rival_quote",
  /** Kiểu chào kênh thiếu câu hỏi cho khán giả trong 45 giây đầu. */
  OpeningIssueRivalQuestion = "life.opening_issue_rival_question",
  /** Văn mẫu của đối thủ theo thứ tự: bốn kiểu mở, mẫu thân truyện, mẫu mời giữa truyện; nơi duy nhất chứa văn mẫu. */
  RivalSamples = "life.rival_samples",
  /** Luật mở đầu của bốn kiểu, cùng thứ tự RIVAL_OPENING_STYLES. */
  RivalOpeningRules = "life.rival_opening_rules",
  /** Thân truyện đọc nguyên tiêu đề YouTube thay vì tên truyện riêng. */
  OpeningIssueTitleInBody = "life.opening_issue_title_in_body",
  /** Ba câu đầu không nói bằng lời thường ai làm gì với ai và mất gì. */
  OpeningIssueHookConcrete = "life.opening_issue_hook_concrete",
  /** Câu đầu là châm ngôn/ẩn dụ trừu tượng kiểu "không phải … mà là …". */
  OpeningIssueHookAbstract = "life.opening_issue_hook_abstract",
  /** Mẫu regex (mỗi mục một nhánh) nhận cách gọi nhân vật hoặc quan hệ trong ba câu đầu. */
  HookRelationPattern = "life.hook_relation_pattern",
  /** Mẫu regex (mỗi mục một nhánh) nhận hành động ức hiếp hoặc thứ bị mất trong ba câu đầu. */
  HookActionPattern = "life.hook_action_pattern",
  /** Mẫu regex (mỗi mục một nhánh) nhận câu châm ngôn/ẩn dụ trừu tượng ở câu đầu. */
  HookAbstractPattern = "life.hook_abstract_pattern",
  /** Khối YÊU CẦU MỞ ĐẦU đưa vào prompt viết truyện. */
  RivalOpeningBlock = "life.rival_opening_block",
  /** Thiếu số liệu có nguồn trong trailer. */
  TrailerIssueNumbers = "life.trailer_issue_numbers",
  /** Nhịp kết của trailer thiếu lời thoại hoặc câu hỏi tò mò. */
  TrailerIssueQuestion = "life.trailer_issue_question",
  /** Tên nhân vật chính không khớp phần giới thiệu trong thân. */
  TrailerIssueName = "life.trailer_issue_name",
  /** Câu chuyển không phải một câu trần thuật của người kể. */
  TrailerIssueTransition = "life.trailer_issue_transition",
  /** Mô tả tên nhân vật chính do AI trả cùng trailer. */
  TrailerSchemaProtagonist = "life.trailer_schema_protagonist",
  /** Lỗi khi đoạn trích AI trả không có trong thân. */
  TeaserStepExcerptMissing = "life.teaser_step_excerpt_missing",
  /** Mô tả lời dẫn do model viết; giữ khóa pack cũ. */
  TeaserSchemaExcerpt = "life.teaser_schema_excerpt",
  /** Mô tả trường câu nối trong schema teaser. */
  TeaserSchemaBridge = "life.teaser_schema_bridge",
  /** Dặn câu nối khi truyện kể ngôi thứ nhất. */
  TeaserStepNarratorFirst = "life.teaser_step_narrator_first",
  /** Dặn câu nối khi truyện kể ngôi thứ ba. */
  TeaserStepNarratorThird = "life.teaser_step_narrator_third",
  /** Dặn câu nối khi dàn ý không nói rõ ngôi kể. */
  TeaserStepNarratorUnknown = "life.teaser_step_narrator_unknown",
  /** Đoạn dẫn thật kèm nguồn để Writer học giọng radio. */
  TrailerVoiceSamples = "life.trailer_voice_samples",
  /** Chỉ dẫn đọc thành tiếng cho bản ghép đầu tiên. */
  TeaserReadAloud = "life.teaser_read_aloud",
  /** Kiểu mở đã chọn khi dựng bản so sánh. */
  TrailerStyleRequest = "life.trailer_style_request",
  /** System prompt viết trailer và câu chuyển. */
  TeaserStepSystem = "life.teaser_step_system",
  /** Tên kênh thật dùng trong lời chào. */
  TeaserStepChannel = "life.teaser_step_channel",
  /** Prompt viết trailer và câu chuyển. */
  TeaserStepPrompt = "life.teaser_step_prompt",
  /** Lý do chặn khi thân truyện không có biến cố. */
  TeaserStepBodyBlocked = "life.teaser_step_body_blocked",
  /** Khối lỗi lượt trước đưa vào prompt thử lại. */
  TeaserStepPreviousIssues = "life.teaser_step_previous_issues",
  /** Nhãn danh mục của bản học cấu trúc. */
  ReferenceCategories = "life.reference_categories",
  /** Mô tả trường loại móc câu cho AI phân tích. */
  ReferenceHookTypeDescription = "life.reference_hook_type_description",
  /** Prompt viết lại toàn hồi yếu nhất. */
  RewriteActPrompt = "life.rewrite_act_prompt",
  /** Dòng đầu bản học: cỡ mẫu. */
  ReferenceLessonSample = "life.reference_lesson_sample",
  /** Dòng luật tần suất của bản học. */
  ReferenceLessonRule = "life.reference_lesson_rule",
  /** Dòng trung vị phút xung đột chính. */
  ReferenceLessonConflict = "life.reference_lesson_conflict",
  /** Dòng thay thế khi chưa có phút xung đột chính. */
  ReferenceLessonNoConflict = "life.reference_lesson_no_conflict",
  /** Dòng trung vị số lần leo thang. */
  ReferenceLessonEscalation = "life.reference_lesson_escalation",
  /** Dòng trung vị tỉ lệ thoại. */
  ReferenceLessonDialogue = "life.reference_lesson_dialogue",
  /** Mô tả trường người gây xung đột của hồ sơ. */
  SchemaConflictAgent = "life.schema_conflict_agent",
  /** Mô tả trường động cơ của hồ sơ. */
  SchemaConflictMotive = "life.schema_conflict_motive",
  /** Mô tả trường lợi ích của hồ sơ. */
  SchemaConflictBenefit = "life.schema_conflict_benefit",
  /** Mô tả trường điểm yếu của hồ sơ. */
  SchemaConflictWeakness = "life.schema_conflict_weakness",
  /** Mô tả trường hậu quả của hồ sơ. */
  SchemaConflictConsequence = "life.schema_conflict_consequence",
  /** Mô tả trường phản ứng của hồ sơ. */
  SchemaConflictResponse = "life.schema_conflict_response",
  /** Mô tả trường người gây xung đột của phương án. */
  SchemaDirectionAgent = "life.schema_direction_agent",
  /** Mô tả trường chuỗi đối đầu của phương án. */
  SchemaDirectionConfrontations = "life.schema_direction_confrontations",
  /** Mô tả trường hành động tạo bước ngoặt của phương án. */
  SchemaDirectionAction = "life.schema_direction_action",
  /** Mô tả điểm logic của phương án. */
  SchemaDirectionLogic = "life.schema_direction_logic",
  /** Mô tả trường số nhịp đổi tình thế của Doctor. */
  SchemaDoctorTurnCount = "life.schema_doctor_turn_count",
  /** Lỗi lượt 1 Architect: quá nhiều phương án dùng mô-típ di vật. */
  DirectionsRelicIssue = "life.directions_relic_issue",
  /** Lỗi lượt 1 Architect: thiếu đa dạng cơ chế cao trào. */
  DirectionsMechanismIssue = "life.directions_mechanism_issue",
}
