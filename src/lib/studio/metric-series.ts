import { and, between, eq, notLike, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiUsage } from "@/db/schema";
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
