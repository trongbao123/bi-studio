import { and, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { staleRunningCutoff } from "./stale-jobs";
import { observedImageRunPercent, type WorkforceLiveRun } from "@/components/crew/workforce-model";
import { db } from "@/db";
import { chapters, crewJobs, series, videos } from "@/db/schema";
import { CREW_ROLE_IDS } from "./roster";

const LIVE_RUN_LIMIT = 60;
const WEEK_MS = 7 * 86_400_000;

function readLiveWorkforceAttempts() {
  return db().select({
      id: crewJobs.id, role: crewJobs.role, status: crewJobs.status, model: crewJobs.model,
      title: chapters.title, summary: crewJobs.summary,
      runUrl: crewJobs.runUrl, videoRunUrl: videos.runUrl,
      progressOrigin: sql<unknown>`${videos.progress}->'sceneMatrix'`,
      imageStep: sql<unknown>`case when ${crewJobs.role} = 'image-artist' and ${series.channel} = 'chuyen-doi'
        then ${videos.progress}->'steps'->'images' end`,
    }).from(crewJobs)
      .leftJoin(videos, eq(videos.id, crewJobs.videoId))
      .leftJoin(chapters, eq(chapters.id, sql`coalesce(${crewJobs.chapterId}, ${videos.chapterId})`))
      .leftJoin(series, eq(series.id, chapters.seriesId))
      .where(and(inArray(crewJobs.status, ["running", "queued"]), inArray(crewJobs.role, CREW_ROLE_IDS)))
      .orderBy(sql`case when ${crewJobs.status} = 'running' then 0 else 1 end`, desc(crewJobs.id))
      .limit(LIVE_RUN_LIMIT + 1);
}

/** Read registered role measurements, exact inspector entries and a bounded page of live attempts. */
export async function workforceExecutionOverview() {
  const database = db();
  const elapsed = sql`extract(epoch from (${crewJobs.finishedAt} - ${crewJobs.startedAt}))`;
  const measured = sql`${crewJobs.status} in ('done','returned','failed','skipped') and ${crewJobs.finishedAt} > ${crewJobs.startedAt}`;
  const cutoff = new Date(Date.now() - WEEK_MS);
  const [running, weekly, outcomes, openJobs, blockedVideos, latestAttempts, live] = await Promise.all([
    database.selectDistinctOn([crewJobs.role], {
      role: crewJobs.role,
      id: crewJobs.id,
      videoId: videos.id,
      model: crewJobs.model,
      title: chapters.title,
      summary: crewJobs.summary,
      startedAt: crewJobs.startedAt,
    }).from(crewJobs)
      .leftJoin(videos, eq(videos.id, crewJobs.videoId))
      .leftJoin(chapters, eq(chapters.id, videos.chapterId))
      .where(and(eq(crewJobs.status, "running"), gte(crewJobs.startedAt, staleRunningCutoff())))
      .orderBy(crewJobs.role, sql`${crewJobs.startedAt} desc nulls last`, desc(crewJobs.id)),
    database.select({
      role: crewJobs.role,
      jobs7d: sql<number>`count(*)`.mapWith(Number),
      successes: sql<number>`count(*) filter (where ${crewJobs.status} = 'done')`.mapWith(Number),
      attempts: sql<number>`count(*) filter (where ${crewJobs.status} in ('done','returned','failed'))`.mapWith(Number),
      averageSeconds: sql<number | null>`avg(${elapsed}) filter (where ${measured})`.mapWith(Number),
      totalSeconds: sql<number | null>`sum(${elapsed}) filter (where ${measured})`.mapWith(Number),
    }).from(crewJobs)
      .where(and(gte(crewJobs.startedAt, cutoff), sql`${crewJobs.startedAt} <= now()`))
      .groupBy(crewJobs.role),
    database.selectDistinctOn([crewJobs.role], {
      role: crewJobs.role,
      status: crewJobs.status,
      id: crewJobs.id,
      failed7d: sql<number>`count(*) filter (where ${crewJobs.status} = 'failed')
        over (partition by ${crewJobs.role})`.mapWith(Number),
    }).from(crewJobs)
      .where(and(gte(crewJobs.finishedAt, cutoff), sql`${crewJobs.finishedAt} <= now()`,
        sql`${crewJobs.status} in ('done','returned','failed')`))
      .orderBy(crewJobs.role, desc(crewJobs.finishedAt), desc(crewJobs.id)),
    database.select({ role: crewJobs.role, status: crewJobs.status, total: count() }).from(crewJobs)
      .where(and(inArray(crewJobs.status, ["queued", "running"]), inArray(crewJobs.role, CREW_ROLE_IDS))).groupBy(crewJobs.role, crewJobs.status),
    database.select({ total: count() }).from(videos).where(sql`
      ${videos.status} = 'awaiting_approval'
      or (${videos.status} = 'held' and ${videos.qc}->>'decision' is distinct from 'reject')
      or (${videos.status} = 'failed' and (${videos.error} like 'QC: approval%' or ${videos.error} like 'QC: held%'))
    `),
    database.selectDistinctOn([crewJobs.role], { role: crewJobs.role, id: crewJobs.id })
      .from(crewJobs)
      .where(and(inArray(crewJobs.role, CREW_ROLE_IDS), inArray(crewJobs.status, ["done", "returned", "failed", "skipped"])))
      .orderBy(crewJobs.role, desc(crewJobs.id)),
    readLiveWorkforceAttempts(),
  ]);
  const weeklyByRole = new Map(weekly.map((row) => [row.role, row]));
  const runningByRole = new Map(running.map((row) => [row.role, row]));
  let longestRole: (typeof CREW_ROLE_IDS)[number] | null = null;
  let longestSeconds = 0;
  for (const role of CREW_ROLE_IDS) {
    const totalSeconds = weeklyByRole.get(role)?.totalSeconds ?? 0;
    if (totalSeconds <= longestSeconds) continue;
    longestRole = role;
    longestSeconds = totalSeconds;
  }
  const latestRunIdByRole = new Map(latestAttempts.map(({ role, id }) => [role, id]));
  const outcomeByRole = new Map(outcomes.map((row) => [row.role, row]));
  const queuedByRole = new Map(openJobs.filter(({ status }) => status === "queued").map(({ role, total }) => [role, total]));
  const runningTotal = openJobs.reduce((sum, { status, total }) => status === "running" ? sum + total : sum, 0);
  const liveRuns = live.slice(0, LIVE_RUN_LIMIT).flatMap((run): WorkforceLiveRun[] => {
    if (run.status !== "queued" && run.status !== "running") return [];
    const canShowImageProgress = run.status === "running" && run.role === "image-artist";
    const percent = canShowImageProgress ? observedImageRunPercent({
      attemptId: run.id, snapshot: run.progressOrigin, runUrl: run.runUrl, videoRunUrl: run.videoRunUrl, step: run.imageStep,
    }) : null;
    return [{ id: run.id, role: run.role, status: run.status, model: run.model, title: run.title, summary: run.summary, percent }];
  });
  return { liveRuns, liveTruncated: live.length > LIVE_RUN_LIMIT, weeklyByRole, runningByRole, longestRole, latestRunIdByRole, outcomeByRole, queuedByRole, runningTotal, blockedVideoCount: blockedVideos[0]?.total ?? 0 };
}
