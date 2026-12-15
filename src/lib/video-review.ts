import type { Video, VideoQc } from "@/db/schema";
import type { QcIssue } from "@/lib/crew/qc-types";

/** Lỗi do pipeline ghi khi video dừng chờ chủ kênh xem (`QC: approval…`/`QC: held…`) — không phải hỏng thật. */
export const QC_REVIEW_ERROR = /^QC: (approval|held)/;
/** Backend (`reviewableVideo` ở studio/actions.ts) chỉ cho duyệt video `failed` khi lỗi mở đầu bằng `QC: approval`. */
const QC_APPROVAL_ERROR = /^QC: approval/;

/** Video states shown in the owner review queue. */
export const REVIEW_STATUSES: readonly Video["status"][] = ["awaiting_approval", "held"];
const APPROVABLE_UPLOAD_STATUSES: readonly Video["uploadStatus"][] = ["none", "failed"];

export type ReviewCandidate = Pick<Video, "status" | "uploadStatus" | "error" | "youtubeVideoId">;

/** Chủ kênh duyệt đăng được video này không — cùng điều kiện với `approveVideo`/`reviewableVideo` ở backend. */
export function canOwnerApprove(video: ReviewCandidate): boolean {
  if (video.youtubeVideoId || !APPROVABLE_UPLOAD_STATUSES.includes(video.uploadStatus)) return false;
  if (REVIEW_STATUSES.includes(video.status)) return true;
  return video.status === "failed" && QC_APPROVAL_ERROR.test(video.error ?? "");
}

/** Tách video cần chú ý thành "chờ chủ kênh duyệt" và "hỏng thật", mỗi nhóm chặn trần `limit`. */
export function splitTodoVideos<T extends ReviewCandidate>(rows: T[], limit: number): { review: T[]; broken: T[] } {
  const review = rows.filter(canOwnerApprove);
  const broken = rows.filter((row) => !canOwnerApprove(row));
  return { review: review.slice(0, limit), broken: broken.slice(0, limit) };
}

const HUB_TAB_BY_STATUS: Record<Video["status"], string> = {
  queued: "running", rendering: "running", ready: "ready", failed: "failed", published: "published", awaiting_approval: "review", held: "review",
};

/** Link mở video ở panel của trang /videos, đúng tab chứa video (panel chỉ mở được video nằm trong danh sách). */
export function videoHubHref(status: Video["status"], id: number): string {
  return `/videos?loc=${HUB_TAB_BY_STATUS[status]}&v=${id}`;
}

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;

/** "2:05" / "1:02:05" từ số giây trên bản xuất (âm hoặc không hữu hạn → 0:00). */
export function formatQcTime(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const hours = Math.floor(total / SECONDS_PER_HOUR);
  const minutes = Math.floor((total % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const pad = (n: number) => String(n).padStart(2, "0");
  const rest = `${hours ? pad(minutes) : minutes}:${pad(total % SECONDS_PER_MINUTE)}`;
  return hours ? `${hours}:${rest}` : rest;
}

const AI_UNAVAILABLE_NOTE: Record<NonNullable<VideoQc["aiUnavailable"]>, string> = {
  quota: "AI chưa chấm được — hết hạn mức",
  cpu: "QC CPU lỗi — AI chưa chấm đủ",
  kaggle: "QC trên Kaggle lỗi — AI chưa chấm đủ",
  infrastructure: "Hạ tầng QC lỗi — AI chưa chấm đủ",
  disabled: "QC AI đang tắt — chưa có điểm AI",
};
const CPU_BUDGET_NOTE = "Hết ngân sách QC CPU — AI chưa chấm hết các đoạn mẫu";
const SCORE_DECIMALS = 10;
const MAX_SHOWN_ISSUES = 3;

export type QcHoldInput = {
  score: number | null;
  passScore: number;
  aiUnavailable: VideoQc["aiUnavailable"] | null;
  cpuBudgetExhausted: boolean;
  issues: QcIssue[];
};

export type QcHoldView = {
  scoreLine: string;
  belowThreshold: boolean;
  aiNote: string | null;
  totalIssues: number;
  issues: { at: number; time: string; note: string; major: boolean }[];
};

function aiNoteOf({ aiUnavailable, cpuBudgetExhausted }: Pick<QcHoldInput, "aiUnavailable" | "cpuBudgetExhausted">): string | null {
  if (aiUnavailable) return AI_UNAVAILABLE_NOTE[aiUnavailable];
  return cpuBudgetExhausted ? CPU_BUDGET_NOTE : null;
}

/** Lỗi nghiêm trọng đứng trước, cùng mức thì theo thời điểm xuất hiện trong video. */
function byUrgency(a: QcIssue, b: QcIssue): number {
  if (a.severity !== b.severity) return a.severity === "major" ? -1 : 1;
  return a.at - b.at;
}

/** Dữ liệu cho khối "Vì sao bị giữ": điểm so ngưỡng, nguyên nhân AI chưa chấm, vài lỗi đầu kèm mốc thời gian. */
export function describeQcHold({ score, passScore, aiUnavailable, cpuBudgetExhausted, issues }: QcHoldInput): QcHoldView {
  const shownScore = score === null ? "Chưa có điểm QC" : `Điểm QC ${Math.round(score * SCORE_DECIMALS) / SCORE_DECIMALS}`;
  return {
    scoreLine: `${shownScore} · ngưỡng đạt ${passScore}`,
    belowThreshold: score !== null && score < passScore,
    aiNote: aiNoteOf({ aiUnavailable, cpuBudgetExhausted }),
    totalIssues: issues.length,
    issues: [...issues].sort(byUrgency).slice(0, MAX_SHOWN_ISSUES)
      .map((issue) => ({ at: issue.at, time: formatQcTime(issue.at), note: issue.note, major: issue.severity === "major" })),
  };
}

const LONG_VIDEO_FILE = "long.mp4";

/** Id asset `long.mp4` của video (bản chủ kênh đang duyệt), `null` khi chưa có bản xuất. */
export function longAssetIdOf(assets: Record<string, number> | null): number | null {
  const assetId = assets?.[LONG_VIDEO_FILE] ?? null;

  return assetId;
}
