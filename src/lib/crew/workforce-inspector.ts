import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { staleRunningCutoff } from "@/lib/crew/stale-jobs";
import { db } from "@/db";
import { chapters, crewJobs, series, videos } from "@/db/schema";
import type { CrewRoleId } from "./roster";

export const WORKFORCE_RUN_LIMIT = 20;

const attemptFields = {
  id: crewJobs.id, role: crewJobs.role, attempt: crewJobs.attempt, status: crewJobs.status, model: crewJobs.model,
  videoId: crewJobs.videoId, chapterId: crewJobs.chapterId, seriesId: crewJobs.seriesId,
  startedAt: crewJobs.startedAt, finishedAt: crewJobs.finishedAt, summary: crewJobs.summary, runUrl: crewJobs.runUrl,
};

/** Get a selected role's visible queue and recent audit history without transferring output blobs. */
export async function readWorkforceRuns(role: CrewRoleId) {
  const [pending, recent] = await Promise.all([
    db().select(attemptFields).from(crewJobs)
      .where(and(eq(crewJobs.role, role), inArray(crewJobs.status, ["running", "queued"])))
      .orderBy(sql`case when ${crewJobs.status} = 'running' then 0 else 1 end`, desc(crewJobs.id)).limit(WORKFORCE_RUN_LIMIT),
    db().select(attemptFields).from(crewJobs).where(eq(crewJobs.role, role)).orderBy(desc(crewJobs.id)).limit(WORKFORCE_RUN_LIMIT),
  ]);
  return { pending, recent };
}

type WorkforceRunQuery = { role: CrewRoleId; runId?: number };

/** Resolve an attempt only within its owning role, including a possibly deleted video reference. */
export async function readWorkforceRun({ role, runId }: WorkforceRunQuery) {
  const selector = runId === undefined ? and(eq(crewJobs.status, "running"), gte(crewJobs.startedAt, staleRunningCutoff())) : eq(crewJobs.id, runId);
  const [run] = await db().select({
    ...attemptFields, output: crewJobs.output,
    video: { id: videos.id, assets: videos.assets },
    videoTitle: chapters.title, videoProgress: videos.progress,
    episode: { id: chapters.id, title: chapters.title },
    project: { id: series.id, title: series.title, genre: series.genre },
  }).from(crewJobs)
    .leftJoin(videos, eq(videos.id, crewJobs.videoId))
    .leftJoin(chapters, eq(chapters.id, sql`coalesce(${crewJobs.chapterId}, ${videos.chapterId})`))
    .leftJoin(series, eq(series.id, sql`coalesce(${crewJobs.seriesId}, ${chapters.seriesId})`))
    .where(and(eq(crewJobs.role, role), selector)).orderBy(desc(crewJobs.id)).limit(1);
  return run ?? null;
}

export type WorkforceRun = Awaited<ReturnType<typeof readWorkforceRun>>;
