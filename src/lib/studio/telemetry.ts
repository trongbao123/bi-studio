import { createHash } from "node:crypto";
import { and, count, desc, eq, inArray, notLike, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiUsage, chapters, crewJobs, series, videos } from "@/db/schema";
import { loadCliStatus } from "@/lib/ai/cli-status";
import { quotaDay } from "@/lib/ai/usage";
import { CARD_TITLES, PROGRESS_OF, TITLES, type NodeId } from "@/lib/flow/model";
import { TREE_EDGES } from "@/lib/flow/edges";
import { kaggleNow, normalizeProgress } from "@/lib/flow/progress";
import { stableJson } from "@/lib/live/events";
import { taskStateOf } from "./task-state";

const BOARD_LIMIT = 80;
const ATTEMPT_LIMIT = 40;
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

async function readTaskDetails(taskId: number) {
  const [taskRows, attempts, progressRows] = await Promise.all([
    tasksQuery().where(eq(videos.id, taskId)),
    db().select(attemptFields).from(crewJobs).where(eq(crewJobs.videoId, taskId)).orderBy(desc(crewJobs.id)).limit(ATTEMPT_LIMIT),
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
  return { task: { ...task, state: taskStateOf(task) }, attempts, dependencies, attemptLimit: ATTEMPT_LIMIT };
}

/** Recent video tasks and their related attempts. Rows with open work take priority over completed history. */
export async function loadTaskBoard(taskId?: number) {
  const [rows, detail] = await Promise.all([
    tasksQuery().orderBy(sql`case when ${videos.status} in ('ready', 'published') and ${videos.uploadStatus} <> 'failed' then 1 else 0 end`,
      desc(videos.updatedAt), desc(videos.id)).limit(BOARD_LIMIT),
    taskId === undefined ? null : readTaskDetails(taskId),
  ]);
  return { tasks: rows.map((task) => ({ ...task, state: taskStateOf(task) })), detail, limit: BOARD_LIMIT };
}

export type StudioAttempt = Pick<typeof crewJobs.$inferSelect, keyof typeof attemptFields>;

async function readMonitorAttempts() {
  return db().select(attemptFields).from(crewJobs)
    .where(inArray(crewJobs.status, ["running", "failed", "returned"]))
    .orderBy(sql`case when ${crewJobs.status} = 'running' then 0 else 1 end`, desc(crewJobs.id)).limit(MONITOR_LIMIT);
}

/** Active video runners and recent error signals from the database, independent of external quota endpoints. */
export async function loadStudioMonitor() {
  const [workers, attempts, renderCounts, usage, cli, failures] = await Promise.all([
    db().select({ id: videos.id, title: chapters.title, updatedAt: videos.updatedAt, progress: videos.progress, runUrl: videos.runUrl, uploadStatus: videos.uploadStatus })
      .from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .where(sql`${videos.status} = 'rendering' or ${videos.uploadStatus} = 'uploading'`)
      .orderBy(desc(videos.updatedAt), desc(videos.id)).limit(MONITOR_LIMIT),
    readMonitorAttempts(),
    db().select({ status: videos.status, total: count() }).from(videos)
      .where(inArray(videos.status, ["queued", "rendering", "awaiting_approval", "held", "failed"])).groupBy(videos.status).orderBy(videos.status),
    db().select({ model: aiUsage.model, calls: aiUsage.calls, limited: aiUsage.limited }).from(aiUsage)
      .where(and(eq(aiUsage.day, quotaDay()), notLike(aiUsage.model, "\\_%"))).orderBy(aiUsage.model),
    loadCliStatus(),
    db().select({ id: videos.id, title: chapters.title, error: videos.error, uploadError: videos.uploadError, updatedAt: videos.updatedAt })
      .from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .where(sql`(${videos.status} = 'failed' or ${videos.uploadStatus} = 'failed') and
        (${videos.error} is not null or ${videos.uploadError} is not null)`)
      .orderBy(desc(videos.updatedAt), desc(videos.id)).limit(MONITOR_LIMIT),
  ]);
  const active = workers.map(({ progress, ...worker }) => {
    const snapshot = normalizeProgress(progress);
    const errors = Object.entries(snapshot.steps).flatMap(([node, step]) =>
      step.state === "error" && step.error ? [{ step: TITLES[node as NodeId] ?? node, error: step.error }] : []);
    return { ...worker, errors, kaggle: kaggleNow(snapshot) };
  });
  return { active, attempts, renderCounts, usage, cli, failures, limit: MONITOR_LIMIT };
}

export type StudioScope = { view: "tasks" | "monitor"; taskId?: number };
export type TaskBoard = Awaited<ReturnType<typeof loadTaskBoard>>;
export type MonitorSnapshot = Awaited<ReturnType<typeof loadStudioMonitor>>;

/** Return an opaque stable hash, without sending task or provider details over SSE. */
export function snapshotFingerprint(snapshot: TaskBoard | MonitorSnapshot): string {
  return createHash("sha256").update(stableJson(snapshot)).digest("base64url");
}

/** Read the same scoped projection used by the initial page and the refreshed server view. */
export async function studioFingerprint({ view, taskId }: StudioScope) {
  const snapshot = view === "tasks" ? await loadTaskBoard(taskId) : await loadStudioMonitor();
  return snapshotFingerprint(snapshot);
}

