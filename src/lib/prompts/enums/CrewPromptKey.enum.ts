/** Khoá prompt thuộc nhóm crew; giá trị là tên khoá không kèm tiền tố `prompt:`. */
export enum CrewPromptKey {
  /** Ghi chú mood dựng cho kênh lịch sử. */
  FilmMoodLichSu = "crew.film_mood_lich_su",
  /** Ghi chú mood dựng cho kênh chuyện đời. */
  FilmMoodChuyenDoi = "crew.film_mood_chuyen_doi",
  /** Ghi chú khi vai Film Editor chưa có bài học nào. */
  FilmLessonsEmpty = "crew.film_lessons_empty",
  /** Dòng chuyển cảnh được dùng trong biên phong cách kênh. */
  FilmStyleTransitions = "crew.film_style_transitions",
  /** Dòng zoom camera tối đa và tông màu được dùng. */
  FilmStyleZoomGrades = "crew.film_style_zoom_grades",
  /** Dòng nhịp cảnh theo từng mức. */
  FilmStylePace = "crew.film_style_pace",
  /** Dòng SFX được dùng. */
  FilmStyleSfx = "crew.film_style_sfx",
  /** Dòng mở đầu trailer của kênh có mở đầu. */
  FilmStyleColdOpen = "crew.film_style_cold_open",
  /** Dòng báo kênh không có mở đầu trailer. */
  FilmStyleNoColdOpen = "crew.film_style_no_cold_open",
  /** Chỉ dẫn hệ thống cho vòng sửa theo lỗi QC. */
  FilmPatchSystem = "crew.film_patch_system",
  /** Nội dung vòng sửa: lỗi QC, lời kể và shot cần sửa. */
  FilmPatchPrompt = "crew.film_patch_prompt",
  /** Chỉ dẫn hệ thống cho lượt chốt mở đầu trailer và ghi chú. */
  FilmColdOpenSystem = "crew.film_cold_open_system",
  /** Nội dung lượt chốt mở đầu trailer: tóm tắt toàn bộ shot. */
  FilmColdOpenPrompt = "crew.film_cold_open_prompt",
  /** Chỉ dẫn hệ thống cho lượt dựng một cửa sổ. */
  FilmWindowSystem = "crew.film_window_system",
  /** Nội dung lượt dựng một cửa sổ: biên phong cách, bài học, lời kể, shot. */
  FilmWindowPrompt = "crew.film_window_prompt",
  /** Nhãn gắn vào lời đọc ước lượng ở bằng chứng điểm rơi. */
  AnalystEstimatedNarration = "crew.analyst_estimated_narration",
  /** Mốc giây và mức giảm giữ chân của điểm rơi. */
  AnalystEvidenceBase = "crew.analyst_evidence_base",
  /** Mô tả cảm xúc, nhịp, tông màu của shot tại điểm rơi. */
  AnalystEvidenceShot = "crew.analyst_evidence_shot",
  /** Ghi chú khi không định vị được shot tại điểm rơi. */
  AnalystEvidenceNoShot = "crew.analyst_evidence_no_shot",
  /** Số đo CTR ảnh thu nhỏ kèm lưu ý không suy ra nguyên nhân rời video. */
  AnalystReach = "crew.analyst_reach",
  /** Chỉ dẫn hệ thống cho Analyst: tìm nguyên nhân khán giả rời đi. */
  AnalystSystem = "crew.analyst_system",
  /** Nội dung phân tích điểm rơi giữ chân của một video. */
  AnalystPrompt = "crew.analyst_prompt",
  /** Chỉ dẫn hệ thống cho Research: tóm lý do outlier và đề xuất 3 đề tài. */
  ResearchSystem = "crew.research_system",
  /** Dòng tóm tắt một video outlier của đối thủ. */
  ResearchOutlierLine = "crew.research_outlier_line",
  /** Nội dung Research: kênh, số ngày và danh sách outlier. */
  ResearchPrompt = "crew.research_prompt",
  /** Chỉ dẫn hệ thống cho Producer viết bản tin ngày. */
  ProducerSystem = "crew.producer_system",
  /** Chỉ dẫn hệ thống cho Retention Editor dự báo điểm rơi. */
  RetentionSystem = "crew.retention_system",
  /** Nội dung Retention Editor: bài học, kịch bản và EDL. */
  RetentionPrompt = "crew.retention_prompt",
  /** Chỉ dẫn hệ thống cho Colorist: đề xuất đổi tông ảnh lệch phong cách. */
  ColoristSystem = "crew.colorist_system",
  /** Nội dung Colorist: đối chiếu từng ảnh với shotId. */
  ColoristPrompt = "crew.colorist_prompt",
  /** Mô tả chuyển động nền nhẹ cho clip Video Artist (tiếng Anh). */
  AmbientMotion = "crew.ambient_motion",
  /** Tiêu đề khối bài học từ số liệu. */
  LessonsHeading = "crew.lessons_heading",
  /** Câu dẫn áp dụng bài học sau văn bản gốc. */
  LessonsApply = "crew.lessons_apply",
}
