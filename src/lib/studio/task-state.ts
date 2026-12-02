import type { CrewJob, Video } from "@/db/schema";
import { quotaCard } from "@/lib/flow/model";

export const TASK_STATE_LABELS = {
  QUEUED: "Xếp hàng",
  BLOCKED: "Tạm giữ",
  RUNNING: "Đang chạy",
  REVIEW: "Chờ duyệt",
  RETRYING: "Đang sửa / thử lại",
  FAILED: "Thất bại",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã hủy",
} as const;

export const ATTEMPT_STATE_LABELS: Record<CrewJob["status"], string> = {
  queued: "Xếp hàng", running: "Đang chạy", done: "Hoàn tất", failed: "Thất bại", returned: "Trả về", skipped: "Bỏ qua",
};

const MAX_VIDEO_ID = 2_147_483_647;

/** Video IDs are positive PostgreSQL integers in both page and live API scopes. */
export function parseStudioTaskId(value: unknown): number | undefined {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return undefined;
  const id = Number(value);
  return id > 0 && id <= MAX_VIDEO_ID ? id : undefined;
}

export type TaskState = keyof typeof TASK_STATE_LABELS;

export type TaskStateInput = Pick<Video, "status" | "uploadStatus" | "error"> & {
  returning: boolean;
  currentAttempt: Pick<CrewJob, "attempt" | "status"> | null;
};

/** Only persisted review, holds, or active retry evidence can override the render state. */
export function taskStateOf(task: TaskStateInput): TaskState {
  if (task.status === "published") return "COMPLETED";
  if (task.status === "awaiting_approval") return "REVIEW";
  if (task.status === "held") return "BLOCKED";
  if (task.status === "failed") {
    if (task.error?.startsWith("QC: approval")) return "REVIEW";
    if (/^QC: (held|reject)\b/.test(task.error ?? "")) return "BLOCKED";
    return "FAILED";
  }
  if (task.uploadStatus === "failed") return "FAILED";
  if (task.uploadStatus === "uploading") return "RUNNING";
  if (task.status === "ready") return "COMPLETED";
  if (task.status === "queued") {
    if (quotaCard(task)) return "BLOCKED";
    return task.returning ? "RETRYING" : "QUEUED";
  }
  const activeRetry = task.currentAttempt?.status === "running" && task.currentAttempt.attempt > 1;
  return activeRetry || task.returning ? "RETRYING" : "RUNNING";
}
