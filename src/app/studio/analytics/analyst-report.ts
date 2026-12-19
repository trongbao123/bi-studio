import { and, desc, eq, inArray, sql } from "drizzle-orm";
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

/** Nhận định kèm bản đăng mà nó thuộc về. */
export type PublicationDiagnosisRow = PublicationDiagnosis & {
  /** Khoá kênh của bản đăng. */
  channel: string;
  /** Id video trên YouTube. */
  youtubeId: string;
};

/** Một bản đăng cần tra nhận định. */
export type PublicationRef = {
  /** Khoá kênh. */
  channel: string;
  /** Id video trên YouTube. */
  youtubeId: string;
};

/**
 * Khoá tra nhận định của một bản đăng; cùng id video ở hai kênh khác nhau không lẫn.
 *
 * @param channel - Khoá kênh.
 * @param youtubeId - Id video trên YouTube.
 * @returns Khoá dạng `kênh:id`.
 */
export function diagnosisKey(channel: string, youtubeId: string): string {
  return `${channel}:${youtubeId}`;
}

/**
 * Gom các lượt Analyst theo bản đăng rồi chọn nhận định hiển thị cho từng bản bằng `pickPublicationDiagnosis`.
 *
 * @param newestFirst - Các lượt `done`, mới nhất trước, của nhiều bản đăng.
 * @returns Nhận định theo `diagnosisKey`; bản đăng không có lượt nào thì không có khoá.
 */
export function groupPublicationDiagnoses(newestFirst: PublicationDiagnosisRow[]): Map<string, PublicationDiagnosis> {
  const rowsByKey = new Map<string, PublicationDiagnosisRow[]>();
  for (const row of newestFirst) {
    const key = diagnosisKey(row.channel, row.youtubeId);
    const rowsOfKey = rowsByKey.get(key) ?? [];
    rowsOfKey.push(row);
    rowsByKey.set(key, rowsOfKey);
  }

  const diagnosisByKey = new Map<string, PublicationDiagnosis>();
  for (const [key, rows] of rowsByKey) {
    const picked = pickPublicationDiagnosis(rows);
    if (picked) {
      diagnosisByKey.set(key, picked);
    }
  }

  return diagnosisByKey;
}

/** Điều kiện chọn lượt Analyst đã hoàn thành. */
// clean-scan-allow: role và status của crew_jobs là union trong schema, chưa có enum để dùng
const analystDoneJobs = and(eq(crewJobs.role, "analyst"), eq(crewJobs.status, "done"));

/**
 * Nhận định của nhiều bản đăng bằng đúng một truy vấn, thay cho `readPublicationDiagnosis` từng dòng.
 *
 * @param publications - Các bản đăng cần tra; rỗng thì không truy vấn.
 * @returns Nhận định theo `diagnosisKey`.
 */
export async function readPublicationDiagnoses(publications: PublicationRef[]): Promise<Map<string, PublicationDiagnosis>> {
  if (publications.length === 0) {
    return new Map();
  }

  const youtubeIds = publications.map((publication) => publication.youtubeId);
  const youtubeIdColumn = sql<string>`${crewJobs.output}->>'youtubeId'`;
  const rows = await db().select({
    channel: sql<string>`${crewJobs.output}->>'channel'`,
    youtubeId: youtubeIdColumn,
    belowThreshold: sql<boolean>`coalesce(${crewJobs.output}->>'belowThreshold', 'false') = 'true'`,
    insight: sql<string | null>`${crewJobs.output}->>'insight'`,
    recommendation: sql<string | null>`${crewJobs.output}->>'recommendation'`,
    finishedAt: crewJobs.finishedAt,
  }).from(crewJobs).where(and(analystDoneJobs, inArray(youtubeIdColumn, youtubeIds))).orderBy(desc(crewJobs.id));

  return groupPublicationDiagnoses(rows);
}
