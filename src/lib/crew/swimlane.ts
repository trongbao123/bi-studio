import type { CrewJob } from "@/db/schema";
import { CREW_ROLE_IDS } from "./roster";

export type CrewTimelineJob = Pick<CrewJob, "id" | "role" | "attempt" | "status" | "startedAt" | "finishedAt" | "summary">;

export function toLanes(jobs: readonly CrewTimelineJob[]) {
  const jobsByRole = new Map<CrewJob["role"], CrewTimelineJob[]>();
  for (const job of jobs) {
    const lane = jobsByRole.get(job.role) ?? [];
    lane.push(job);
    jobsByRole.set(job.role, lane);
  }
  return CREW_ROLE_IDS.flatMap((role) => {
    const jobs = jobsByRole.get(role);
    if (!jobs) return [];
    return [{
      role,
      jobs: jobs.sort((a, b) => a.attempt - b.attempt || Number(a.startedAt) - Number(b.startedAt) || a.id - b.id),
    }];
  });
}

type TimelineBounds = { start: number; end: number; now: number };
const PERCENT = 100;

/** Use original stored job dates. Running jobs extend to the time of this page render. */
export function timelineBounds(jobs: readonly CrewTimelineJob[], now: Date): TimelineBounds {
  const capturedAt = now.getTime();
  let start = Infinity;
  let end = -Infinity;
  for (const job of jobs) {
    if (!job.startedAt) continue;
    const startAt = job.startedAt.getTime();
    const endAt = job.finishedAt?.getTime() ?? (job.status === "running" ? capturedAt : startAt);
    start = Math.min(start, startAt);
    end = Math.max(end, endAt, startAt);
  }
  if (!Number.isFinite(start)) return { start: capturedAt, end: capturedAt, now: capturedAt };
  return { start, end, now: capturedAt };
}

/** Place one job on the shared scale with zero-duration jobs represented as markers. */
export function timelineSpan(job: CrewTimelineJob, bounds: TimelineBounds): { left: number; width: number } | null {
  if (!job.startedAt) return null;
  const start = job.startedAt.getTime();
  const end = job.finishedAt?.getTime() ?? (job.status === "running" ? bounds.now : start);
  const total = Math.max(1, bounds.end - bounds.start);
  return { left: (start - bounds.start) * PERCENT / total, width: Math.max(0, end - start) * PERCENT / total };
}
