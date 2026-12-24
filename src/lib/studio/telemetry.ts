import { createHash } from "node:crypto";
import { and, count, desc, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, crewJobs, series, videos } from "@/db/schema";
import { CREW_OVERRIDES_KEY } from "@/lib/crew/overrides";
import { CARD_TITLES, PROGRESS_OF } from "@/lib/flow/model";
import { TREE_EDGES } from "@/lib/flow/edges";
import { normalizeProgress } from "@/lib/flow/progress";
import { stableJson } from "@/lib/live/events";
import { loadMonitorRevision } from "./monitor/facts-query";
import { taskStateOf } from "./task-state";

const BOARD_LIMIT = 80;
const ATTEMPT_LIMIT = 40;
const JOB_PAGE_SIZE = 24;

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
export type MonitorRevision = Awaited<ReturnType<typeof loadMonitorRevision>>;

/** Return an opaque stable hash, without sending task or provider details over SSE. */
export function snapshotFingerprint(snapshot: TaskBoard | MonitorRevision | Awaited<ReturnType<typeof loadWorkforceEvents>>): string {
  return createHash("sha256").update(stableJson(snapshot)).digest("base64url");
}

const SNAPSHOT_READERS = {
  workforce: () => loadWorkforceEvents(),
  tasks: (query: TaskBoardQuery) => loadTaskBoard(query),
  monitor: () => loadMonitorRevision(new Date()),
};

/** Read the same scoped projection used by the initial page and the refreshed server view. */
export async function studioFingerprint({ view, taskId, beforeJobId }: StudioScope) {
  const snapshot = await SNAPSHOT_READERS[view]({ taskId, beforeJobId });

  return snapshotFingerprint(snapshot);
}
