import { and, count, gte, lt } from "drizzle-orm";
import { db } from "@/db";
import { chapters } from "@/db/schema";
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

/**
 * Đếm chương tạo trong khoảng thời gian.
 * @param from - từ lúc
 * @param until - tới lúc (không gồm)
 * @returns số chương
 */
async function countCreated(from: Date, until: Date): Promise<number> {
  const [row] = await db().select({ total: count() }).from(chapters).where(and(gte(chapters.createdAt, from), lt(chapters.createdAt, until)));

  return row?.total ?? 0;
}

/**
 * Đọc số liệu KPI trang Truyện.
 * @param rows - các chương đang xem
 * @param now - bây giờ
 * @returns số liệu KPI
 */
export async function loadStoriesKpi(rows: StoryRow[], now: Date): Promise<StoriesKpi> {
  const weekMs = DAYS_IN_KPI_WINDOW * MS_PER_DAY;
  const weekAgo = new Date(now.getTime() - weekMs);
  const twoWeeksAgoMs = now.getTime() - WEEKS_BACK * weekMs;
  const twoWeeksAgo = new Date(twoWeeksAgoMs);
  const chapterIds = rows.map((row) => row.chapterId);
  const thisWeekCount = countCreated(weekAgo, now);
  const lastWeekCount = countCreated(twoWeeksAgo, weekAgo);
  const [newThisWeek, newLastWeek, scores] = await Promise.all([thisWeekCount, lastWeekCount, latestCriticScores(chapterIds)]);
  const averageDoctor = averageScore([...scores.values()]);

  return { newThisWeek, newLastWeek, averageDoctor };
}
