import { and, desc, eq, gt, gte, inArray, isNotNull, lt, lte, or, sql } from "drizzle-orm";
import type { Video } from "@/db/schema";
import { db } from "@/db";
import { chapters, crewJobs, series, videos } from "@/db/schema";
import { visibleChannelFilter } from "@/lib/channel-filter";
import { CRITIC_ROLE, OUTLINE_DOCTOR_ROLE, SCHEDULED_UPLOAD } from "@/lib/home/constants/home.constant";

/** Điểm chấm của một video chờ duyệt; null = chưa có điểm đó. */
export type ReviewScores = { qc: number | null; doctor: number | null };

/**
 * Điểm QC (cột `videos.qc.score`) và điểm Script Doctor (lượt `critic` mới nhất của chương, `crew_jobs.score`)
 * cho các video đã chọn — chỉ SELECT, một truy vấn cho cả nhóm.
 */
export async function reviewScores(videoIds: number[]): Promise<Map<number, ReviewScores>> {
  if (!videoIds.length) return new Map();
  const doctorScore = sql<number | null>`(select ${crewJobs.score} from ${crewJobs} where "crew_jobs"."chapter_id" = "videos"."chapter_id" and ${crewJobs.role} = 'critic' and ${crewJobs.score} is not null order by ${crewJobs.id} desc limit 1)`;
  const qcScore = sql<number | null>`case when jsonb_typeof(${videos.qc}->'score') = 'number' then (${videos.qc}->>'score')::double precision end`;
  const rows = await db().select({ id: videos.id, qc: qcScore, doctor: doctorScore }).from(videos).where(inArray(videos.id, videoIds));
  return new Map(rows.map((row) => [row.id, { qc: row.qc, doctor: row.doctor }]));
}

/** Giờ hẹn đăng của video dài từ `since` trở đi (đã lên lịch YouTube) — nguyên liệu cho dải lịch 7 ngày. */
export async function scheduledPublishAts(channel: string | null, since: Date): Promise<Date[]> {
  const rows = await db()
    .select({ publishAt: videos.publishAt })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(visibleChannelFilter(channel), eq(videos.uploadStatus, "scheduled"), gte(videos.publishAt, since), sql`${videos.meta}->'shortClip' is null`))
    .orderBy(desc(videos.publishAt));
  return rows.flatMap((row) => (row.publishAt ? [row.publishAt] : []));
}

/** Điều kiện chỉ lấy video dài: không phải Short và không phải bản gộp. */
const LONG_VIDEO_ONLY = sql`${videos.meta}->'shortClip' is null and ${videos.meta}->'compilation' is null`;

/** Hai loại điểm của một chương. */
export interface ChapterDoctorScores {
  /** Điểm Doctor của kịch bản; null khi chưa chấm. */
  doctor: number | null;
  /** Điểm Doctor của dàn ý; null khi chưa chấm. */
  outline: number | null;
}

/** Một giờ đăng trong tuần, thô từ DB. */
export interface WeekPublishRow {
  /** Giờ hẹn đăng. */
  at: Date;
  /** Khoá kênh. */
  channel: string;
  /** Số chương. */
  chapterNo: number;
  /** Tên chương. */
  title: string;
  /** Trạng thái đăng. */
  uploadStatus: Video["uploadStatus"];
  /** Id video YouTube; null khi chưa lên. */
  youtubeVideoId: string | null;
}

/** Một video dài đã đăng hoặc hẹn giờ, thô từ DB. */
export interface RecentLongVideoRow {
  /** Video trong studio. */
  videoId: number;
  /** Số chương. */
  chapterNo: number;
  /** Tên chương. */
  title: string;
  /** Khoá kênh. */
  channel: string;
  /** Id video YouTube; null khi chưa lên. */
  youtubeVideoId: string | null;
  /** Giờ đăng; null khi chưa hẹn. */
  publishAt: Date | null;
  /** Trạng thái đăng. */
  uploadStatus: Video["uploadStatus"];
  /** Tên file asset → id release. */
  assets: Record<string, number>;
}

/** Video kế tiếp và vừa đăng của một kênh. */
export interface ChannelPublishFacts {
  /** Giờ hẹn đăng sắp tới; null khi chưa hẹn. */
  nextPublishAt: Date | null;
  /** Video vừa đăng; null khi chưa đăng video nào. */
  last: { videoId: number; chapterNo: number; title: string; youtubeVideoId: string | null; assets: Record<string, number> } | null;
}

/**
 * Giờ đăng của video dài trong khoảng [start, end) của các kênh.
 * @param start - đầu khoảng
 * @param end - cuối khoảng, không gồm
 * @param channels - các kênh cần lấy
 * @returns giờ đăng, sớm trước
 */
export async function weekPublishEvents(start: Date, end: Date, channels: readonly string[]): Promise<WeekPublishRow[]> {
  const rows = await db()
    .select({ at: videos.publishAt, channel: series.channel, chapterNo: chapters.number, title: chapters.title, uploadStatus: videos.uploadStatus, youtubeVideoId: videos.youtubeVideoId })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(inArray(series.channel, [...channels]), gte(videos.publishAt, start), lt(videos.publishAt, end), LONG_VIDEO_ONLY))
    .orderBy(videos.publishAt);

  const dated = rows.flatMap((row) => (row.at ? [{ ...row, at: row.at }] : []));

  return dated;
}

/**
 * Video dài đã lên YouTube hoặc đang hẹn giờ, mới nhất trước.
 * @param channel - một kênh; null = mọi kênh đang chạy
 * @param limit - số video tối đa
 * @param activeChannels - các kênh đang chạy
 * @returns video, giờ đăng mới trước
 */
export async function recentLongVideos(channel: string | null, limit: number, activeChannels: readonly string[]): Promise<RecentLongVideoRow[]> {
  const channels = channel ? [channel] : [...activeChannels];
  const isOnYoutube = or(isNotNull(videos.youtubeVideoId), eq(videos.uploadStatus, SCHEDULED_UPLOAD));
  const rows = await db()
    .select({
      videoId: videos.id, chapterNo: chapters.number, title: chapters.title, channel: series.channel, youtubeVideoId: videos.youtubeVideoId,
      publishAt: videos.publishAt, uploadStatus: videos.uploadStatus, assets: videos.assets,
    })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(inArray(series.channel, channels), isOnYoutube, LONG_VIDEO_ONLY))
    .orderBy(sql`${videos.publishAt} desc nulls last`, desc(videos.id))
    .limit(limit);

  return rows;
}

/**
 * Số video dài đã đăng lên YouTube có giờ đăng trong khoảng.
 * @param start - đầu khoảng
 * @param end - cuối khoảng, không gồm
 * @param channels - các kênh cần đếm
 * @returns số video
 */
export async function publishedCountBetween(start: Date, end: Date, channels: readonly string[]): Promise<number> {
  const [row] = await db()
    .select({ total: sql<number>`count(*)`.mapWith(Number) })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(inArray(series.channel, [...channels]), isNotNull(videos.youtubeVideoId), gte(videos.publishAt, start), lt(videos.publishAt, end), LONG_VIDEO_ONLY));

  return row?.total ?? 0;
}

/**
 * Điểm Doctor của kịch bản và của dàn ý theo chương, lấy lượt chấm mới nhất của mỗi loại.
 * @param chapterIds - các chương cần điểm
 * @returns map chương → điểm; chương chưa chấm không có mục
 */
export async function chapterDoctorScores(chapterIds: number[]): Promise<Map<number, ChapterDoctorScores>> {
  if (chapterIds.length === 0) {
    return new Map();
  }

  const rows = await db()
    .selectDistinctOn([crewJobs.chapterId, crewJobs.role], { chapterId: crewJobs.chapterId, role: crewJobs.role, score: crewJobs.score })
    .from(crewJobs)
    .where(and(inArray(crewJobs.chapterId, chapterIds), inArray(crewJobs.role, [CRITIC_ROLE, OUTLINE_DOCTOR_ROLE]), isNotNull(crewJobs.score)))
    .orderBy(crewJobs.chapterId, crewJobs.role, desc(crewJobs.id));
  const scores = new Map<number, ChapterDoctorScores>();
  for (const row of rows) {
    if (row.chapterId === null) {
      continue;
    }

    const current = scores.get(row.chapterId) ?? { doctor: null, outline: null };
    const key = row.role === OUTLINE_DOCTOR_ROLE ? "outline" : "doctor";
    scores.set(row.chapterId, { ...current, [key]: row.score });
  }

  return scores;
}

/**
 * Mục tiêu số từ của các bộ truyện.
 * @param seriesIds - các bộ truyện
 * @returns map bộ truyện → mục tiêu số từ
 */
export async function seriesTargetWords(seriesIds: number[]): Promise<Map<number, number>> {
  if (seriesIds.length === 0) {
    return new Map();
  }

  const rows = await db().select({ id: series.id, target: series.targetWords }).from(series).where(inArray(series.id, seriesIds));

  const entries = rows.map((row) => [row.id, row.target] as const);

  return new Map(entries);
}

/**
 * Giờ hẹn đăng sắp tới và video vừa đăng của từng kênh.
 * @param channels - các kênh cần lấy
 * @param now - bây giờ
 * @returns map kênh → thông tin
 */
export async function channelPublishFacts(channels: readonly string[], now: Date): Promise<Map<string, ChannelPublishFacts>> {
  const [nextRows, lastRows] = await Promise.all([
    db().select({ channel: series.channel, nextAt: sql<Date | null>`min(${videos.publishAt})` })
      .from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).innerJoin(series, eq(series.id, chapters.seriesId))
      .where(and(inArray(series.channel, [...channels]), eq(videos.uploadStatus, SCHEDULED_UPLOAD), gt(videos.publishAt, now), LONG_VIDEO_ONLY))
      .groupBy(series.channel),
    db().selectDistinctOn([series.channel], { channel: series.channel, videoId: videos.id, chapterNo: chapters.number, title: chapters.title, youtubeVideoId: videos.youtubeVideoId, assets: videos.assets })
      .from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).innerJoin(series, eq(series.id, chapters.seriesId))
      .where(and(inArray(series.channel, [...channels]), isNotNull(videos.youtubeVideoId), lte(videos.publishAt, now), LONG_VIDEO_ONLY))
      .orderBy(series.channel, desc(videos.publishAt)),
  ]);
  const emptyEntries = channels.map((channel): [string, ChannelPublishFacts] => [channel, { nextPublishAt: null, last: null }]);
  const facts = new Map<string, ChannelPublishFacts>(emptyEntries);
  for (const row of nextRows) {
    const nextPublishAt = row.nextAt ? new Date(row.nextAt) : null;
    const previousLast = facts.get(row.channel)?.last ?? null;
    facts.set(row.channel, { nextPublishAt, last: previousLast });
  }

  for (const row of lastRows) {
    const last = { videoId: row.videoId, chapterNo: row.chapterNo, title: row.title, youtubeVideoId: row.youtubeVideoId, assets: row.assets };
    const previousNext = facts.get(row.channel)?.nextPublishAt ?? null;
    facts.set(row.channel, { nextPublishAt: previousNext, last });
  }

  return facts;
}
