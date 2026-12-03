import type { VideoQc } from "@/db/schema";

const MAX_QC_SCORE = 100;

interface PublicationReview {
  qc?: VideoQc | null;
  assetId?: number | null;
  passScore: number;
  humanApproval?: boolean;
}

export const PUBLICATION_REVIEW_REQUIRED = "Bản xuất cần được QC đầy đủ, đạt ngưỡng chất lượng và xử lý hết lỗi nghiêm trọng trước khi đăng.";

/** An approval applies only to the immutable asset inspected by QC. */
export function passesPublicationReview({ qc, assetId, passScore, humanApproval }: PublicationReview): boolean {
  if (!qc || !assetId || !Number.isSafeInteger(assetId) || assetId < 1 || qc.sourceAssetId !== assetId) return false;
  if (qc.machinePass !== true || qc.aiCoverage !== 1) return false;
  if (typeof qc.score !== "number" || !Number.isFinite(qc.score) || !Number.isFinite(passScore) || qc.score < passScore || qc.score > MAX_QC_SCORE) return false;
  if (typeof qc.editorialFloor !== "number" || !Number.isFinite(qc.editorialFloor) || qc.editorialFloor < passScore || qc.editorialFloor > MAX_QC_SCORE) return false;
  if (!Array.isArray(qc.issues) || qc.issues.some((issue) => issue?.severity !== "minor")) return false;
  return qc.decision === "publish" || (humanApproval === true && qc.decision === "approval");
}
