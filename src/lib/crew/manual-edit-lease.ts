import type { videoStatus } from "@/db/schema";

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
