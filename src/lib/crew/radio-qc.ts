import { REQUIRED_EDITORIAL_SCORES, VISUAL_MATCH_CRITERION, type QcCriterion, type QcWindowVerdict } from "./qc-types";

const RADIO_IGNORED_CRITERION = VISUAL_MATCH_CRITERION;

/** Tiêu chí dựng bắt buộc đạt của video radio. */
export const RADIO_EDITORIAL_SCORES: readonly QcCriterion[] = REQUIRED_EDITORIAL_SCORES.filter((criterion) => criterion !== RADIO_IGNORED_CRITERION);

/**
 * Verdict của một cửa sổ radio theo đúng kiểu radio, bất kể model vẫn chấm khớp lời kể.
 * Kernel suy `retentionRisk` từ trung bình `pacing` và `visualMatch`, nên radio lấy lại theo `pacing`.
 * @param verdict - verdict thô của engine QC
 * @returns verdict không còn điểm và lỗi khớp lời kể
 */
export function radioWindowVerdict(verdict: QcWindowVerdict): QcWindowVerdict {
  const scores = { ...verdict.scores, [RADIO_IGNORED_CRITERION]: null, retentionRisk: verdict.scores.pacing };
  const issues = verdict.issues.filter((issue) => issue.criterion !== RADIO_IGNORED_CRITERION);

  return { scores, issues };
}
