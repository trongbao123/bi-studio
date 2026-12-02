import { sql } from "drizzle-orm";
import { crewJobs, videos, type videoStatus } from "@/db/schema";

type VideoStatus = (typeof videoStatus.enumValues)[number];

export const MANUAL_EDIT_LEASE_MS = 1_800_000;

export type ManualEditLease = {
  jobId: number;
  token: string;
  expiresAt: number;
  previousStatus: VideoStatus;
};

type ReclaimManualEditInput = {
  lease?: ManualEditLease;
  jobId: number;
  now: number;
  videoStatus: VideoStatus;
  videoRunUrl: string | null;
  jobRunUrl: string | null;
};

/** Chỉ chiếm lại chính job đã hết lease, và giữ quyền ưu tiên của một lượt dựng mới hơn. */
export function canReclaimManualEdit({ lease, jobId, now, videoStatus, videoRunUrl, jobRunUrl }: ReclaimManualEditInput): boolean {
  if (!lease || lease.jobId !== jobId || !lease.token || !Number.isFinite(lease.expiresAt) || lease.expiresAt > now) return false;
  return videoStatus !== "rendering" || videoRunUrl === jobRunUrl;
}

type LegacyManualRunInput = Omit<ReclaimManualEditInput, "jobId" | "lease"> & {
  startedAt: Date | null;
  updatedAt: Date;
  retiring?: boolean;
};

/** Dấu hiệu từ DB để tra GitHub, chỉ hợp lệ nếu cả hai bản ghi cùng chủ và đã quá cửa sổ heartbeat. */
export function legacyManualRunUrl({ now, videoStatus, videoRunUrl, jobRunUrl, startedAt, updatedAt, retiring }: LegacyManualRunInput): string | null {
  if (videoStatus === "published") return null;
  if (!retiring && videoStatus !== "rendering" && videoStatus !== "queued") return null;
  if (!jobRunUrl || videoRunUrl !== jobRunUrl || !startedAt) return null;
  const lastSeenAt = Math.max(startedAt.getTime(), updatedAt.getTime());
  if (!Number.isFinite(lastSeenAt) || lastSeenAt + MANUAL_EDIT_LEASE_MS > now) return null;
  return jobRunUrl;
}

const MAX_RUN_LOOKUP_MS = 5_000;

/** Chỉ công nhận lượt GitHub đã kết thúc ở đúng repo cấu hình. Không dùng URL từ DB làm đích gửi token. */
export async function confirmedTerminalManualRun(runUrl: string | null | undefined): Promise<string | null> {
  if (!runUrl) return null;
  const match = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/actions\/runs\/(\d+)$/.exec(runUrl);
  const repo = process.env.GITHUB_REPOSITORY ?? process.env.GH_REPO;
  const token = process.env.GH_TOKEN;
  if (!match || match[1].toLowerCase() !== repo?.toLowerCase() || !token) return null;
  const runId = Number(match[2]);
  if (!Number.isSafeInteger(runId) || runId <= 0) return null;
  try {
    const runResponse = await fetch(`https://api.github.com/repos/${match[1]}/actions/runs/${runId}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(MAX_RUN_LOOKUP_MS),
    });
    if (!runResponse.ok) return null;
    const run: unknown = await runResponse.json();
    if (typeof run !== "object" || run === null || !("id" in run) || !("status" in run)) return null;
    return run.id === runId && run.status === "completed" ? runUrl : null;
  } catch {
    return null;
  }
}


/** Chặn các lượt dựng thông thường thay bản nguồn mà job thủ công cũ còn sở hữu. */
export function withoutRunningLegacyEdit() {
  return sql`not exists (
    select 1 from ${crewJobs}
    where ${crewJobs.videoId} = ${videos.id} and ${crewJobs.runUrl} = ${videos.runUrl}
      and ${crewJobs.role} = 'film-editor' and ${crewJobs.model} = 'người' and ${crewJobs.status} = 'running'
  )`;
}
