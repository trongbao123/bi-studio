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
