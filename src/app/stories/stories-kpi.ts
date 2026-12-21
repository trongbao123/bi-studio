import { and, count, eq, gte, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series } from "@/db/schema";
import type { StoryRow } from "@/lib/story-flow/board";
import { latestCriticScores } from "@/lib/story/series-view";
import { DAYS_IN_KPI_WINDOW, MS_PER_DAY } from "./constants/stories.constant";
import { averageScore } from "./shelf-view";

/** Số tuần lùi để lấy kỳ trước. */
const WEEKS_BACK = 2;

/** Số liệu ba thẻ KPI cần truy vấn. */
export interface StoriesKpi {
  /** Chương tạo trong 7 ngày qua. */
  newThisWeek: number;
  /** Chương tạo trong 7 ngày trước đó. */
  newLastWeek: number;
  /** Điểm Doctor trung bình các chương đang xem, null khi chưa chấm. */
  averageDoctor: number | null;
}

/** Khoảng thời gian và các kênh để đếm chương mới. */
interface CreatedRange {
  /** Từ lúc. */
  from: Date;
  /** Tới lúc (không gồm). */
  until: Date;
  /** Các kênh tính. */
  channels: string[];
}

/**
 * Đếm chương tạo trong khoảng thời gian.
 * @param range - từ lúc, tới lúc (không gồm), các kênh tính
 * @returns số chương
 */
async function countCreated(range: CreatedRange): Promise<number> {
  const inRange = and(gte(chapters.createdAt, range.from), lt(chapters.createdAt, range.until), inArray(series.channel, range.channels));
  const [row] = await db().select({ total: count() }).from(chapters).innerJoin(series, eq(series.id, chapters.seriesId)).where(inRange);

  return row?.total ?? 0;
}

/**
 * Đọc số liệu KPI trang Truyện.
 * @param rows - các chương đang xem
 * @param now - bây giờ
 * @param channels - các kênh tính chương mới
 * @returns số liệu KPI
 */
export async function loadStoriesKpi(rows: StoryRow[], now: Date, channels: string[]): Promise<StoriesKpi> {
  const weekMs = DAYS_IN_KPI_WINDOW * MS_PER_DAY;
  const weekAgo = new Date(now.getTime() - weekMs);
  const twoWeeksAgoMs = now.getTime() - WEEKS_BACK * weekMs;
  const twoWeeksAgo = new Date(twoWeeksAgoMs);
  const chapterIds = rows.map((row) => row.chapterId);
  const noChannels = channels.length === 0;
  const thisWeekCount = noChannels ? Promise.resolve(0) : countCreated({ from: weekAgo, until: now, channels });
  const lastWeekCount = noChannels ? Promise.resolve(0) : countCreated({ from: twoWeeksAgo, until: weekAgo, channels });
  const [newThisWeek, newLastWeek, scores] = await Promise.all([thisWeekCount, lastWeekCount, latestCriticScores(chapterIds)]);
  const averageDoctor = averageScore([...scores.values()]);

  const kpi: StoriesKpi = { newThisWeek, newLastWeek, averageDoctor };

  return kpi;
}
