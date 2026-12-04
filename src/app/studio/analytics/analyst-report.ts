import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { crewJobs } from "@/db/schema";

/** Nhận định của lượt Analyst hoàn thành cho đúng bản đăng và kênh. */
export async function readPublicationDiagnosis(channel: string, youtubeId: string) {
  const [job] = await db().select({
    belowThreshold: sql<boolean>`coalesce(${crewJobs.output}->>'belowThreshold', 'false') = 'true'`,
    insight: sql<string | null>`${crewJobs.output}->>'insight'`,
    recommendation: sql<string | null>`${crewJobs.output}->>'recommendation'`,
    finishedAt: crewJobs.finishedAt,
  }).from(crewJobs).where(and(eq(crewJobs.role, "analyst"), eq(crewJobs.status, "done"),
    sql`${crewJobs.output}->>'youtubeId' = ${youtubeId}`, sql`${crewJobs.output}->>'channel' = ${channel}`)).orderBy(desc(crewJobs.id)).limit(1);
  return job ?? null;
}
