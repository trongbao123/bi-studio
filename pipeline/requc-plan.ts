// requc:<id>[+<id>…] — chạy LẠI riêng QC AI trên bản xuất đã có (không dựng lại): phần thuần chọn video hợp lệ
// và đổi kết quả QC thành quyết định ghi DB. I/O (tải asset, chạy QC, ghi status/đăng) nằm ở `requc.ts`.
import type { VideoQc, videos } from "@/db/schema";
import { qcDecisionStatus, qcKeptProblems, type QcKeptStatus } from "./crew/qc-outcome";
import type { QcRevisionResult } from "./crew/revision";

const REQUC_PREFIX = "requc:";
/** Khoá cache Actions dựng từ tham số không cho dấu phẩy nên `+` là dấu ngăn chính; vẫn nhận "," khi chạy tay. */
const ID_SEPARATOR = /[+,]/;
const RERUNNABLE_STATUSES: ReadonlySet<string> = new Set(["awaiting_approval", "held"]);
const LONG_ASSET = "long.mp4";
const PERCENT_SCALE = 100;

/** Tham số lệnh `requc:<id>[+<id>…]` (JOB_ARG của render.yml) → danh sách id video không trùng; ném lỗi nếu có id không phải số nguyên dương. */
export function parseRequcArg(arg: string): number[] {
  const parts = arg.startsWith(REQUC_PREFIX) ? arg.slice(REQUC_PREFIX.length).split(ID_SEPARATOR) : [];
  const ids = parts.map((part) => (/^\d+$/.test(part) ? Number(part) : 0));
  if (!ids.length || ids.some((id) => !Number.isSafeInteger(id) || id < 1)) throw new Error(`Lệnh requc sai: "${arg}" (cần requc:<id video>[+<id>…]).`);
  return [...new Set(ids)];
}

/** Phần của một dòng `videos` mà `requcSkipReason` cần xét. */
export type RequcCandidate = {
  status: (typeof videos.$inferSelect)["status"];
  youtubeVideoId: string | null;
  assets: Readonly<Record<string, number>>;
  qc: Pick<VideoQc, "sourceAssetId"> | null;
};

/** Lý do KHÔNG chạy lại QC được cho video này; `null` = hợp lệ (chưa đăng, đang chờ duyệt/giữ, `long.mp4` đúng bản QC từng chấm). */
export function requcSkipReason(video: RequcCandidate): string | null {
  if (video.youtubeVideoId) return "đã có trên YouTube";
  if (!RERUNNABLE_STATUSES.has(video.status)) return `status "${video.status}" không phải awaiting_approval/held`;
  const assetId = video.assets[LONG_ASSET];
  if (!assetId) return `chưa có ${LONG_ASSET} trên release`;
  if (!video.qc) return "chưa có kết quả QC để đối chiếu bản xuất";
  if (video.qc.sourceAssetId !== assetId) return `asset ${LONG_ASSET} (${assetId}) khác bản QC từng chấm (${video.qc.sourceAssetId ?? "không rõ"})`;
  return null;
}

/** Phần kết quả QC mà `requcOutcome` cần — tập con của `QcRevisionResult`. */
export type RequcReview = Pick<QcRevisionResult, "decision" | "score" | "issues" | "machineProblems" | "aiCoverage" | "aiUnavailable" | "errorReason">;

export type RequcOutcome =
  | { kind: "keep"; reason: string }
  | { kind: "apply"; status: QcKeptStatus; decision: QcRevisionResult["decision"]; problems: string[] };

/** Quyết định sau QC lại: QC AI vẫn lỗi/chưa chấm được thì giữ nguyên video; còn lại dùng đúng bảng tra status của lượt dựng (`qcDecisionStatus`, `qcKeptProblems`). */
export function requcOutcome(review: RequcReview): RequcOutcome {
  if (review.errorReason) return { kind: "keep", reason: review.errorReason };
  if (review.aiUnavailable) return { kind: "keep", reason: `QC AI vẫn chưa chạy được (${review.aiUnavailable}), phủ ${Math.round(review.aiCoverage * PERCENT_SCALE)}%` };
  if (review.score === null) return { kind: "keep", reason: "QC AI chưa chấm được điểm" };
  return { kind: "apply", status: qcDecisionStatus(review.decision), decision: review.decision, problems: qcKeptProblems(review) };
}
