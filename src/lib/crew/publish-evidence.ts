import type { VideoQc } from "@/db/schema";

const MAX_QC_SCORE = 100;

interface PublicationReview {
  qc?: VideoQc | null;
  assetId?: number | null;
  passScore: number;
  humanApproval?: boolean;
}

/** Chủ kênh không duyệt đè được: file hỏng kỹ thuật (QC máy trượt) hoặc không phải bản QC đã chấm. */
export const OWNER_OVERRIDE_BLOCKED = "Không duyệt được: QC máy báo bản xuất lỗi kỹ thuật (hình/tiếng/độ dài) hoặc chưa chấm đúng bản này. Hãy Render lại hoặc Chấm QC lại.";

export const PUBLICATION_REVIEW_REQUIRED = "Bản xuất cần được QC đầy đủ, đạt ngưỡng chất lượng và xử lý hết lỗi nghiêm trọng trước khi đăng.";

/**
 * `decide` chỉ trả `approval` khi QC AI chưa xem đủ (`aiCoverage < 1`) nếu thiếu do hạ tầng (hết quota, đăng nhập
 * hết hạn…) — mọi thiếu sót do nội dung đều là `held`/`revise`. Bản như vậy chỉ được đăng khi chủ kênh tự duyệt:
 * đường tự động (không `humanApproval`) vẫn đòi QC AI đầy đủ.
 */
function isInfrastructureUnreviewedApproval(qc: VideoQc, humanApproval: boolean | undefined): boolean {
  return Boolean(humanApproval) && qc.decision === "approval" && qc.aiCoverage < 1;
}

const OWNER_APPROVABLE_AI_GAPS: ReadonlySet<string> = new Set(["quota", "kaggle", "cpu", "disabled"]);

/**
 * QC máy đạt và phần AI còn thiếu được phép duyệt tay (hạ tầng đã phân loại hoặc hết ngân sách CPU).
 * Trước duyệt: chỉ `approval` + `humanApproval`. Sau duyệt (`approveVideo` đổi `decision` → `publish`, giữ cờ quota) đường
 * đăng không truyền `humanApproval` nên nhận `publish` — pipeline không bao giờ tự ghi `publish` kèm cờ này (`decide` trả `approval`).
 * AI chấm thấp / lỗi nội dung / QC máy trượt không vào đây.
 */
function isOwnerApprovedAiGap(qc: VideoQc, humanApproval: boolean | undefined, passScore: number): boolean {
  const budgetGap = qc.cpuBudgetExhausted && qc.aiCoverage < 1;
  if (!qc.machinePass || !(budgetGap || OWNER_APPROVABLE_AI_GAPS.has(qc.aiUnavailable ?? ""))) return false;
  const approved = qc.decision === "publish" || (humanApproval === true && qc.decision === "approval");
  if (!approved) return false;
  return qc.score === null || (Number.isFinite(qc.score) && qc.score >= passScore && qc.score <= MAX_QC_SCORE);
}

/** QC đã chấm đúng bản xuất này và phần kiểm máy (file không hỏng kỹ thuật) đạt. */
function isTechnicallySoundExport(qc: VideoQc | null | undefined, assetId: number | null | undefined): qc is VideoQc {
  const isValidAsset = Number.isSafeInteger(assetId) && (assetId ?? 0) >= 1;
  const isSameExport = isValidAsset && qc?.sourceAssetId === assetId;
  const isMachinePassed = Boolean(qc?.machinePass);

  return isSameExport && isMachinePassed;
}

/**
 * Chủ kênh được duyệt đè bản QC AI giữ lại (điểm dưới ngưỡng, lỗi nội dung) sau khi tự xem: chỉ cần đúng bản QC đã
 * chấm và file không hỏng kỹ thuật. `approveVideo` ghi `ownerOverride` để đường đăng tự động nhận ra.
 */
export function canOwnerOverride({ qc, assetId }: Pick<PublicationReview, "qc" | "assetId">): boolean {
  return isTechnicallySoundExport(qc, assetId);
}

/** An approval applies only to the immutable asset inspected by QC. */
export function passesPublicationReview({ qc, assetId, passScore, humanApproval }: PublicationReview): boolean {
  if (!isTechnicallySoundExport(qc, assetId)) return false;

  const isOwnerOverridden = Boolean(qc.ownerOverride) && qc.decision === "publish";
  if (isOwnerOverridden) return true;

  if (isInfrastructureUnreviewedApproval(qc, humanApproval)) {
    const scoreOk = qc.score === null || (Number.isFinite(qc.score) && qc.score >= passScore && qc.score <= MAX_QC_SCORE);
    return scoreOk && Array.isArray(qc.issues) && qc.issues.every((issue) => issue?.severity === "minor");
  }
  if (isOwnerApprovedAiGap(qc, humanApproval, passScore)) return Array.isArray(qc.issues) && qc.issues.every((issue) => issue?.severity === "minor");
  // `aiCoverage` là tỷ lệ trên tập cửa sổ đã chọn (`qc.sampledWindows`), nên 1 nghĩa là mọi cửa sổ mẫu đều đã chấm.
  if (qc.aiCoverage !== 1) return false;
  if (typeof qc.score !== "number" || !Number.isFinite(qc.score) || !Number.isFinite(passScore) || qc.score < passScore || qc.score > MAX_QC_SCORE) return false;
  if (typeof qc.editorialFloor !== "number" || !Number.isFinite(qc.editorialFloor) || qc.editorialFloor < passScore || qc.editorialFloor > MAX_QC_SCORE) return false;
  if (!Array.isArray(qc.issues) || qc.issues.some((issue) => issue?.severity !== "minor")) return false;
  return qc.decision === "publish" || (humanApproval === true && qc.decision === "approval");
}
