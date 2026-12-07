import { createHash } from "node:crypto";
import { and, count, desc, eq, inArray, lt, notLike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiUsage, appSettings, chapters, crewJobs, series, videos } from "@/db/schema";
import { CREW_OVERRIDES_KEY } from "@/lib/crew/overrides";
import { loadCliStatus } from "@/lib/ai/cli-status";
import { quotaDay } from "@/lib/ai/usage";
import { CARD_TITLES, PROGRESS_OF, TITLES, type NodeId } from "@/lib/flow/model";
import { TREE_EDGES } from "@/lib/flow/edges";
import { kaggleNow, normalizeProgress } from "@/lib/flow/progress";
import { stableJson } from "@/lib/live/events";
import { readMetricSeries, readRolePressure, pipelineStatusCounts } from "./metric-series";
import { renderStage } from "./render-progress";
import { taskStateOf } from "./task-state";

const BOARD_LIMIT = 80;
const ATTEMPT_LIMIT = 40;
const JOB_PAGE_SIZE = 24;
const MONITOR_LIMIT = 20;

const attemptFields = {
  id: crewJobs.id, videoId: crewJobs.videoId, role: crewJobs.role, status: crewJobs.status,
  attempt: crewJobs.attempt, model: crewJobs.model, startedAt: crewJobs.startedAt, finishedAt: crewJobs.finishedAt,
  summary: crewJobs.summary, runUrl: crewJobs.runUrl,
};

const taskFields = {
  id: videos.id, title: chapters.title, channel: series.channel, status: videos.status,
  uploadStatus: videos.uploadStatus, error: videos.error, uploadError: videos.uploadError, runUrl: videos.runUrl,
  updatedAt: videos.updatedAt,
  returning: sql<boolean>`coalesce(length(${videos.meta}->'qcReturn'->>'note') > 0, false)`,
};

function tasksQuery() {
  const database = db();
  const activeAttempt = database.select({ status: crewJobs.status, attempt: crewJobs.attempt })
    .from(crewJobs)
    .where(and(eq(crewJobs.videoId, videos.id), eq(crewJobs.runUrl, videos.runUrl), eq(crewJobs.status, "running")))
    .orderBy(desc(crewJobs.id)).limit(1).as("active_attempt");
  return database.select({ ...taskFields, currentAttempt: { status: activeAttempt.status, attempt: activeAttempt.attempt } })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .leftJoinLateral(activeAttempt, sql`true`).$dynamic();
}

async function readTaskDetails({ taskId, beforeJobId }: { taskId: number; beforeJobId?: number }) {
  const [taskRows, attempts, progressRows] = await Promise.all([
    tasksQuery().where(eq(videos.id, taskId)),
    db().select(attemptFields).from(crewJobs).where(and(eq(crewJobs.videoId, taskId), beforeJobId === undefined ? undefined : lt(crewJobs.id, beforeJobId))).orderBy(desc(crewJobs.id)).limit(ATTEMPT_LIMIT + 1),
    db().select({ progress: videos.progress }).from(videos).where(eq(videos.id, taskId)),
  ]);
  const [task] = taskRows;
  if (!task) return null;

  const { steps } = normalizeProgress(progressRows[0]?.progress);
  const dependencies = TREE_EDGES.flatMap(([source, target]) => {
    const sourceId = PROGRESS_OF[source];
    const targetId = PROGRESS_OF[target];
    if (!sourceId || !targetId) return [];
    const sourceStep = steps[sourceId];
    const targetStep = steps[targetId];
    if (!sourceStep || !targetStep) return [];
    return [{ source, target, label: `${CARD_TITLES[source]} → ${CARD_TITLES[target]}`, state: sourceStep.state }];
  });
  const page = attempts.slice(0, ATTEMPT_LIMIT);
  return { task: { ...task, state: taskStateOf(task) }, attempts: page, dependencies, nextCursor: attempts.length > page.length ? page.at(-1)?.id : undefined };
}

async function readCrewJobPage(beforeJobId?: number) {
  const rows = await db().select({ ...attemptFields, episode: chapters.title, episodeNumber: chapters.number, project: series.title })
    .from(crewJobs)
    .leftJoin(videos, eq(videos.id, crewJobs.videoId))
    .leftJoin(chapters, eq(chapters.id, sql`coalesce(${crewJobs.chapterId}, ${videos.chapterId})`))
    .leftJoin(series, eq(series.id, sql`coalesce(${crewJobs.seriesId}, ${chapters.seriesId})`))
    .where(beforeJobId === undefined ? undefined : lt(crewJobs.id, beforeJobId))
    .orderBy(desc(crewJobs.id))
    .limit(JOB_PAGE_SIZE + 1);
  const jobs = rows.slice(0, JOB_PAGE_SIZE);
  return { jobs, nextJobCursor: rows.length > JOB_PAGE_SIZE ? jobs.at(-1)?.id : undefined };
}

type TaskBoardQuery = { taskId?: number; beforeJobId?: number };

/** Read a cursor page of individual jobs and a separate overview of recent video statuses. */
export async function loadTaskBoard({ taskId, beforeJobId }: TaskBoardQuery = {}) {
  if (taskId !== undefined) return { tasks: [], jobs: [], nextJobCursor: undefined, detail: await readTaskDetails({ taskId, beforeJobId }), limit: BOARD_LIMIT };
  const [rows, jobPage] = await Promise.all([
    tasksQuery().orderBy(sql`case
      when ${videos.status} = 'published'
        or (${videos.status} = 'ready' and ${videos.uploadStatus} not in ('failed', 'uploading'))
      then 1 else 0 end`, desc(videos.updatedAt), desc(videos.id)).limit(BOARD_LIMIT),
    readCrewJobPage(beforeJobId),
  ]);
  return { ...jobPage, tasks: rows.map((task) => ({ ...task, state: taskStateOf(task) })), detail: null, limit: BOARD_LIMIT };
}

export type StudioAttempt = Pick<typeof crewJobs.$inferSelect, keyof typeof attemptFields>;

async function readMonitorAttempts() {
  return db().select(attemptFields).from(crewJobs)
    .where(inArray(crewJobs.status, ["running", "failed", "returned"]))
    .orderBy(sql`case when ${crewJobs.status} = 'running' then 0 else 1 end`, desc(crewJobs.id)).limit(MONITOR_LIMIT);
}

/** Active video runners and recent error signals from the database, independent of external quota endpoints. */
export async function loadStudioMonitor() {
  const [workers, attempts, renderCounts, usage, cli, failures, dailyCalls, pressure] = await Promise.all([
    db().select({ id: videos.id, title: chapters.title, updatedAt: videos.updatedAt, progress: videos.progress, runUrl: videos.runUrl, uploadStatus: videos.uploadStatus })
      .from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .where(sql`${videos.status} = 'rendering' or ${videos.uploadStatus} = 'uploading'`)
      .orderBy(desc(videos.updatedAt), desc(videos.id)).limit(MONITOR_LIMIT),
    readMonitorAttempts(),
    db().select({ status: videos.status, uploadStatus: videos.uploadStatus, total: count() }).from(videos)
      .where(or(inArray(videos.status, ["queued", "rendering", "awaiting_approval", "held", "failed"]), inArray(videos.uploadStatus, ["uploading", "failed"])))
      .groupBy(videos.status, videos.uploadStatus).orderBy(videos.status, videos.uploadStatus),
    db().select({ model: aiUsage.model, calls: aiUsage.calls, limited: aiUsage.limited }).from(aiUsage)
      .where(and(eq(aiUsage.day, quotaDay()), notLike(aiUsage.model, "\\_%"))).orderBy(aiUsage.model),
    loadCliStatus(),
    db().select({ id: videos.id, title: chapters.title, error: videos.error, uploadError: videos.uploadError, updatedAt: videos.updatedAt })
      .from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .where(sql`(${videos.status} = 'failed' or ${videos.uploadStatus} = 'failed') and
        (${videos.error} is not null or ${videos.uploadError} is not null)`)
      .orderBy(desc(videos.updatedAt), desc(videos.id)).limit(MONITOR_LIMIT),
    readMetricSeries("aiCalls"),
    readRolePressure(),
  ]);
  const now = new Date();
  const active = workers.map(({ progress, ...worker }) => {
    const snapshot = normalizeProgress(progress);
    const errors = Object.entries(snapshot.steps).flatMap(([node, step]) =>
      step.state === "error" && step.error ? [{ step: TITLES[node as NodeId] ?? node, error: step.error }] : []);
    return { ...worker, errors, kaggle: kaggleNow(snapshot), stage: renderStage({ progress, updatedAt: worker.updatedAt, now }) };
  });
  return { active, attempts, renderCounts: pipelineStatusCounts(renderCounts), usage, cli, failures, dailyCalls, pressure, limit: MONITOR_LIMIT };
}

export async function loadWorkforceEvents() {
  // A queued or long-running attempt may change outside the visible console window.
  const counts = db().select({ role: crewJobs.role, status: crewJobs.status, total: count(), latest: sql<number>`max(${crewJobs.id})` })
    .from(crewJobs).groupBy(crewJobs.role, crewJobs.status).orderBy(crewJobs.role, crewJobs.status);
  const recent = db().select(attemptFields).from(crewJobs)
    .orderBy(sql`greatest(${crewJobs.finishedAt}, ${crewJobs.startedAt}) desc nulls last`, desc(crewJobs.id)).limit(JOB_PAGE_SIZE);
  // Asset writers can replace an asset without touching updated_at; PostgreSQL versions every written row.
  const videoChanges = db().select({
    count: count(), rowVersions: sql<string>`sum(xmin::text::bigint)::text`,
  }).from(videos);
  const configuration = db().select({ updatedAt: appSettings.updatedAt }).from(appSettings)
    .where(eq(appSettings.key, CREW_OVERRIDES_KEY));
  const [events, states, videoRevision, routingRevision] = await Promise.all([recent, counts, videoChanges, configuration]);
  return { events, states, videoRevision, routingRevision };
}

export type StudioScope = { view: "tasks" | "monitor" | "workforce" } & TaskBoardQuery;
export type TaskBoard = Awaited<ReturnType<typeof loadTaskBoard>>;
export type MonitorSnapshot = Awaited<ReturnType<typeof loadStudioMonitor>>;

/** Return an opaque stable hash, without sending task or provider details over SSE. */
export function snapshotFingerprint(snapshot: TaskBoard | MonitorSnapshot | Awaited<ReturnType<typeof loadWorkforceEvents>>): string {
  return createHash("sha256").update(stableJson(snapshot)).digest("base64url");
}

/** Read the same scoped projection used by the initial page and the refreshed server view. */
export async function studioFingerprint({ view, taskId, beforeJobId }: StudioScope) {
  if (view === "workforce") return snapshotFingerprint(await loadWorkforceEvents());
  const snapshot = view === "tasks" ? await loadTaskBoard({ taskId, beforeJobId }) : await loadStudioMonitor();
  return snapshotFingerprint(snapshot);
}
