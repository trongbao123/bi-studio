import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, type Chapter, type Series } from "@/db/schema";
import { loadChapterDoctor, type ChapterDoctor } from "@/lib/chapter-doctor";
import { ChapterStatus } from "./enums/ChapterStatus.enum";
import { listChapterWordRows, previousChapters } from "./service";
import { chapterMainVideo, type ChapterMainVideo } from "./series-view";
import { loadWriteProgress, type WriteProgressView } from "./write-progress-query";
import type { ChapterListRow } from "./chapter-list";

/** Dữ liệu một lần tải trang chương. */
export interface ChapterWorkspace {
  /** Chương đang mở. */
  chapter: Chapter;
  /** Truyện chứa chương. */
  series: Series;
  /** Các chương cùng truyện kèm số từ, theo số chương. */
  rows: ChapterListRow[];
  /** Video dài mới nhất của chương, null khi chưa có. */
  video: ChapterMainVideo | null;
  /** Điểm Script Doctor, null khi chưa chấm. */
  doctor: ChapterDoctor | null;
  /** Tiến độ viết đã lưu, null khi chưa từng viết. */
  progress: WriteProgressView | null;
  /** Các chương trước làm trí nhớ cho prompt thủ công; rỗng khi chương đã duyệt. */
  previous: Awaited<ReturnType<typeof previousChapters>>;
}

/**
 * Tải mọi dữ liệu của trang chương: một truy vấn lấy chương kèm truyện, rồi một lượt song song cho phần còn lại.
 * @param chapterId - Mã chương.
 * @returns Dữ liệu trang, null khi không có chương.
 */
export async function loadChapterWorkspace(chapterId: number): Promise<ChapterWorkspace | null> {
  const [found] = await db().select({ chapter: chapters, series }).from(chapters).innerJoin(series, eq(series.id, chapters.seriesId)).where(eq(chapters.id, chapterId));
  if (!found) {
    return null;
  }

  const { chapter } = found;
  const needsPrevious = chapter.status !== ChapterStatus.Approved;
  const previousLoad = needsPrevious ? previousChapters(chapter) : [];
  const [rows, video, doctor, progress, previous] = await Promise.all([
    listChapterWordRows(chapter.seriesId),
    chapterMainVideo(chapter.id),
    loadChapterDoctor(chapter.id),
    loadWriteProgress(chapter.id),
    previousLoad,
  ]);

  return { chapter, series: found.series, rows, video, doctor, progress, previous };
}
