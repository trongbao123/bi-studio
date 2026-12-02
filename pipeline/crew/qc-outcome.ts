// Ánh xạ kết quả vòng sửa QC (`runQcAndRevise`, spec §8.3) → chuỗi tóm tắt cho `videos.error`/Telegram + trạng thái
// giữ lại ("ready"/"failed" tạm, Task 12 thêm "chờ duyệt"/"held" thật) — tách khỏi `pipeline/history-revision.ts`
// (Task 11) để kênh chuyện đời (`pipeline/life-revision.ts`, Task 11b) dùng LẠI đúng khuôn, không viết lại.
import type { QcDecision } from "@/lib/crew/qc-score";
import type { QcIssue } from "@/lib/crew/qc-types";
import type { MachineQcProblem } from "../qc-machine";

const TOP_ISSUES_SHOWN = 3;
const UNSCORED_LABEL = "chưa chấm được";
const PERCENT_SCALE = 100;

/** Đầu vào `qcSummaryText` — kết quả vòng sửa cần tóm tắt cho `videos.error`/Telegram (bớt tham số rời cho hàm). */
export type QcSummaryInput = { decision: QcDecision; score: number | null; issues: QcIssue[]; machineProblems: MachineQcProblem[]; errorReason?: string };

/**
 * "QC: <decision> — điểm X — tiêu chí: ghi chú (tối đa 3 lỗi) — QC máy: … — lỗi vòng sửa: …" — dùng cho
 * `videos.error` và Telegram ở cả 2 kênh (lịch sử `history-revision.ts`, chuyện đời `life-revision.ts`).
 * `errorReason` có khi vòng sửa dừng đột ngột vì lỗi (xem `RunQcAndReviseInput.discardRound` TSDoc ở `revision.ts`
 * — không có thì bỏ qua đoạn này.
 */
export function qcSummaryText({ decision, score, issues, machineProblems, errorReason }: QcSummaryInput): string {
  const top = issues.slice(0, TOP_ISSUES_SHOWN).map((issue) => `${issue.criterion}: ${issue.note}`).join("; ");
  const machine = machineProblems.map((problem) => problem.note).join("; ");
  return `QC: ${decision} — điểm ${score ?? UNSCORED_LABEL}${top ? ` — ${top}` : ""}${machine ? ` — QC máy: ${machine}` : ""}${errorReason ? ` — lỗi vòng sửa: ${errorReason}` : ""}`;
}

/** `videos.error`/`problems` khi cất video: rỗng = QC cho phép tự đăng (`publish`), còn lại một dòng tóm tắt (`qcSummaryText`). */
export function qcKeptProblems(input: QcSummaryInput): string[] {
  return input.decision === "publish" ? [] : [qcSummaryText(input)];
}

/** `videos.status` sau một quyết định QC DỪNG (§8.4) — khai lại 3 giá trị thay vì import `videos.$inferSelect`
 * (giữ file này thuần, không kéo `@/db/schema`); union con vẫn gán được vào cột status đầy đủ ở nơi gọi. */
export type QcKeptStatus = "ready" | "awaiting_approval" | "held";

/** Bảng tra quyết định → status (§8.4) — dùng CHUNG cho cả 2 kênh thay vì ternary lồng ở từng nơi gọi.
 * `light_fix`/`revise` không bao giờ lọt tới đây (`runQcAndRevise` chỉ trả quyết định DỪNG) nhưng vẫn tra ra
 * `held` để phòng thủ, an toàn hơn mặc định `ready` nếu có lỗi logic ở nơi khác. `reject` không có status
 * riêng (task-12-brief.md) — gộp vào `held`, lý do nằm ở `videos.qc`/`videos.error`. */
const QC_DECISION_STATUS: Record<QcDecision, QcKeptStatus> = {
  publish: "ready",
  approval: "awaiting_approval",
  held: "held",
  reject: "held",
  light_fix: "held",
  revise: "held",
};

/** `videos.status` cho một quyết định QC đã DỪNG — xem TSDoc `QC_DECISION_STATUS`. */
export function qcDecisionStatus(decision: QcDecision): QcKeptStatus {
  return QC_DECISION_STATUS[decision];
}

/**
 * Quyết định QC có CHẶN hoàn tất video không (§8.4 review round 1 #2): `held`/`reject` là video thật sự
 * có vấn đề (QC máy trượt hết vòng sửa, hoặc điểm quá thấp) — giữ lại, KHÔNG chạy tiếp bước hoàn tất
 * (meta/thumbnail/ghi công). `publish`/`approval` đều là video ĐÃ ĐẠT QC (approval chỉ chờ chủ kênh bấm
 * duyệt vì chính sách `hybrid`/`approve`, không phải vì video có lỗi) — PHẢI hoàn tất đầy đủ như `publish`,
 * chỉ khác ở việc có tự đăng hay không (`qcDecisionStatus`/`autoPublishEligible` lo phần đó).
 */
export function qcBlocksFinish(decision: QcDecision): boolean {
  return decision === "held" || decision === "reject";
}

/** Cảnh báo Telegram khi QC AI chưa xem hết video (hết quota giữa chừng) — `null` nếu đã xem đủ (coverage = 1). */
export function qcCoverageWarning(videoId: number, aiCoverage: number): string | null {
  return aiCoverage < 1 ? `⚠️ Video #${videoId} chưa được Gemini xem (QC AI) — ${(aiCoverage * PERCENT_SCALE).toFixed(0)}% cửa sổ đã soát.` : null;
}

/** Cảnh báo Telegram khi quyết định cuối là `held`/`reject` (chủ kênh cần xem tay) — `null` ở các quyết định khác. */
export function qcHeldOrRejectWarning(videoId: number, input: QcSummaryInput): string | null {
  return input.decision === "held" || input.decision === "reject" ? `⚠️ ${qcSummaryText(input)} — video #${videoId}` : null;
}
