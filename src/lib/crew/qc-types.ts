// Kiểu lỗi QC dùng chung cho Film Editor (vòng sửa) và vai QC (Task 9/10/11, chưa làm) — tách riêng vì
// nhiều vai đọc/viết kiểu này trước khi vai QC thật có mặt. File thuần, không I/O.

/** 8 tiêu chí QC có trọng số (xem `global-constraints.md`) — mỗi lỗi QC gắn đúng một tiêu chí để tính điểm. */
export type QcCriterion =
  | "visualMatch"
  | "pacing"
  | "characterConsistency"
  | "voice"
  | "musicSfx"
  | "retentionRisk"
  | "subtitles"
  | "technical";

/**
 * Một lỗi QC theo khung thời gian tuyệt đối của video (giây, từ 0). `shotIds` có khi QC định vị được
 * đúng shot gây lỗi — thiếu thì vai sửa (Film Editor) tự suy shot từ `at`/`until` so với shot của đạo diễn.
 */
export type QcIssue = {
  at: number;
  until: number;
  criterion: QcCriterion;
  severity: "major" | "minor";
  note: string;
  suggestion: string;
  shotIds?: string[];
};

/** Mọi id tiêu chí QC, theo đúng thứ tự khai báo trong `QcCriterion` — dùng để duyệt/validate điểm từng tiêu chí. */
export const QC_CRITERIA: QcCriterion[] = ["visualMatch", "pacing", "characterConsistency", "voice", "musicSfx", "retentionRisk", "subtitles", "technical"];

/** Tiêu chí hình khớp lời kể. */
export const VISUAL_MATCH_CRITERION = "visualMatch" satisfies QcCriterion;

/** Editorial criteria that must meet the channel standard in every reviewed window. */
export const REQUIRED_EDITORIAL_SCORES = ["visualMatch", "pacing", "retentionRisk"] as const satisfies readonly QcCriterion[];

/**
 * Kết quả QC AI (Gemini) cho MỘT cửa sổ ~10 phút của video (Task 9): điểm 0–100 theo từng tiêu chí
 * (`null` khi tiêu chí không áp dụng, ví dụ `characterConsistency` lúc cảnh chỉ có bản đồ) + danh sách lỗi
 * định vị theo giây tuyệt đối của video (mốc tương đối trong cửa sổ đã được cộng `window.from`).
 */
export type QcWindowVerdict = {
  scores: Record<QcCriterion, number | null>;
  issues: QcIssue[];
};
