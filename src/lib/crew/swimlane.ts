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
