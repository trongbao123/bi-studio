import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { crewJobs } from "@/db/schema";

/** Nhận định của một lượt Analyst hoàn thành cho một bản đăng. */
export type PublicationDiagnosis = {
  belowThreshold: boolean;
  insight: string | null;
  recommendation: string | null;
  finishedAt: Date | null;
};

/**
 * Nhận định hiển thị cho bản đăng từ các lượt `done` xếp mới nhất trước: lấy lượt mới nhất CÓ `insight` (lượt kết thúc
 * vì thiếu nội dung gốc không có nhận định, không được che nhận định AI của lượt trước); không lượt nào có thì lấy lượt mới nhất.
 */
export function pickPublicationDiagnosis(newestFirst: PublicationDiagnosis[]): PublicationDiagnosis | null {
  return newestFirst.find((diagnosis) => diagnosis.insight !== null) ?? newestFirst[0] ?? null;
}

/** Nhận định của lượt Analyst hoàn thành cho đúng bản đăng và kênh. */
export async function readPublicationDiagnosis(channel: string, youtubeId: string) {
  const diagnoses = await db().select({
    belowThreshold: sql<boolean>`coalesce(${crewJobs.output}->>'belowThreshold', 'false') = 'true'`,
    insight: sql<string | null>`${crewJobs.output}->>'insight'`,
    recommendation: sql<string | null>`${crewJobs.output}->>'recommendation'`,
    finishedAt: crewJobs.finishedAt,
  }).from(crewJobs).where(and(eq(crewJobs.role, "analyst"), eq(crewJobs.status, "done"),
    sql`${crewJobs.output}->>'youtubeId' = ${youtubeId}`, sql`${crewJobs.output}->>'channel' = ${channel}`)).orderBy(desc(crewJobs.id));
  return pickPublicationDiagnosis(diagnoses);
}
