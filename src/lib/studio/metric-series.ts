import { and, between, eq, notLike, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiUsage, crewJobs, type Video } from "@/db/schema";
import { isCrewRoleId } from "@/lib/crew/roster";
import { quotaDay } from "@/lib/ai/usage";
import { KAGGLE_GPU_USAGE_MODEL } from "@/lib/limits";

const DAYS_DISPLAYED = 7;
const MILLISECONDS_PER_DAY = 86_400_000;

export type DailyMetric = { day: string; value: number | null };
type Observation = { day: string; value: number };
type DailyMetricWindow = { lastDay: string; observations: Observation[] };
type RecordedMetric = "aiCalls" | "gpuMinutes";

function dayBefore(lastDay: string, days: number) {
  const timestamp = Date.parse(lastDay + "T00:00:00Z") - days * MILLISECONDS_PER_DAY;
  return new Date(timestamp).toISOString().slice(0, 10);
}

/** A missing observation stays null even when adjacent days have recorded activity. */
export function dailyMetricSeries({ lastDay, observations }: DailyMetricWindow): DailyMetric[] {
  const values = new Map(observations.map(({ day, value }) => [day, value]));
  return Array.from({ length: DAYS_DISPLAYED }, (_, index) => {
    const day = dayBefore(lastDay, DAYS_DISPLAYED - index - 1);
    return { day, value: values.get(day) ?? null };
  });
}

/** Query the seven calendar dates in the source counter's own time zone. */
export async function readMetricSeries(metric: RecordedMetric): Promise<DailyMetric[]> {
  const lastDay = metric === "gpuMinutes" ? new Date().toISOString().slice(0, 10) : quotaDay();
  const modelFilter = metric === "gpuMinutes" ? eq(aiUsage.model, KAGGLE_GPU_USAGE_MODEL) : notLike(aiUsage.model, "\\_%");
  const observations = await db().select({ day: aiUsage.day, value: sql<number>`sum(${aiUsage.calls})`.mapWith(Number) })
    .from(aiUsage).where(and(between(aiUsage.day, dayBefore(lastDay, DAYS_DISPLAYED - 1), lastDay), modelFilter))
    .groupBy(aiUsage.day);
  return dailyMetricSeries({ lastDay, observations });
}

const PRESSURE_ROLE_LIMIT = 6;
type AttemptTarget = { role: string; attemptId: number };

/** Deep-link to a recorded execution only for roles the inspector can resolve. */
export function pressureAttemptHref({ role, attemptId }: AttemptTarget): string | null {
  if (!isCrewRoleId(role)) return null;
  return `/studio/crew?role=${role}&tab=execution&run=${attemptId}`;
}

/** Group open work and recently finished incidents before applying the role display limit. */
export async function readRolePressure() {
  const queued = sql<number>`count(*) filter (where ${crewJobs.status} = 'queued')`.mapWith(Number);
  const running = sql<number>`count(*) filter (where ${crewJobs.status} = 'running')`.mapWith(Number);
  const incident = sql`${crewJobs.status} in ('returned', 'failed')`;
  const issues = sql<number>`count(*) filter (where ${incident})`.mapWith(Number);
  const attemptId = sql<number>`coalesce(max(${crewJobs.id}) filter (where ${incident}),
      max(${crewJobs.id}) filter (where ${crewJobs.status} = 'running'), max(${crewJobs.id}))`.mapWith(Number);
  return db().select({ role: crewJobs.role, queued, running, issues, attemptId }).from(crewJobs)
    .where(sql`${crewJobs.status} in ('queued', 'running') or
      (${incident} and ${crewJobs.finishedAt} between (timezone('UTC', now()) - interval '24 hours') and timezone('UTC', now()))`)
    .groupBy(crewJobs.role).orderBy(sql`${issues} desc, ${queued} desc, ${running} desc, ${crewJobs.role}`).limit(PRESSURE_ROLE_LIMIT);
}

type VideoStatusCount = Pick<Video, "status" | "uploadStatus"> & { total: number };
type PipelineStatus = Video["status"] | "uploading" | "upload_failed";

/** Each selected video contributes to exactly one bucket, with publication incidents and activity first. */
export function pipelineStatusCounts(rows: VideoStatusCount[]) {
  const totals = new Map<PipelineStatus, number>();
  for (const row of rows) {
    let status: PipelineStatus = row.status;
    if (row.uploadStatus === "uploading") status = "uploading";
    if (row.uploadStatus === "failed") status = "upload_failed";
    totals.set(status, (totals.get(status) ?? 0) + row.total);
  }
  return Array.from(totals, ([status, total]) => ({ status, total }));
}
