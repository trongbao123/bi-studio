import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { editableHeldChapter } from "@/lib/story/held-chapter-edit";
import { ChapterStatus } from "@/lib/story/enums/ChapterStatus.enum";
import { LIFE_GENRE } from "@/lib/story/life";

/** Mã thoát khi mọi trạng thái trang chương cần kiểm đều có chương thật. */
const EXIT_REACHED = 0;

/** Mã thoát khi một trạng thái không có chương nào trên dữ liệu thật. */
const EXIT_EMPTY = 1;

/** Chương chuyện đời đã có chữ: hiện cây hồi, timeline và sách chia hồi. */
const [{ lifeWithContent }] = await db().select({ lifeWithContent: sql<number>`count(*)::int` }).from(chapters)
  .innerJoin(series, eq(series.id, chapters.seriesId)).where(and(eq(series.genre, LIFE_GENRE), sql`btrim(${chapters.content}, E' \t\r\n') <> ''`));

/** Chương không phải chuyện đời đã có chữ (lịch sử và các bộ khác): không có hồi, không có timeline. */
const [{ otherWithContent }] = await db().select({ otherWithContent: sql<number>`count(*)::int` }).from(chapters)
  .innerJoin(series, eq(series.id, chapters.seriesId)).where(and(ne(series.genre, LIFE_GENRE), sql`btrim(${chapters.content}, E' \t\r\n') <> ''`));

/** Chương đang ở trạng thái Held: đã duyệt, video chưa xuất và sửa được kịch bản. */
const [{ held }] = await db().select({ held: sql<number>`count(distinct ${chapters.id})::int` }).from(videos)
  .innerJoin(chapters, eq(chapters.id, videos.chapterId)).innerJoin(series, eq(series.id, chapters.seriesId)).where(editableHeldChapter);

/** Chương chỉ có dàn ý. */
const [{ outlineOnly }] = await db().select({ outlineOnly: sql<number>`count(*)::int` }).from(chapters).where(eq(chapters.status, ChapterStatus.Outline));

/** Chương đã duyệt có video để hiện nút Xem video. */
const [{ approvedWithVideo }] = await db().select({ approvedWithVideo: sql<number>`count(distinct ${chapters.id})::int` }).from(chapters)
  .innerJoin(videos, eq(videos.chapterId, chapters.id)).where(eq(chapters.status, ChapterStatus.Approved));

/** Mã thoát theo kết quả đếm; Held = 0 là trượt vì điều kiện Held (đã duyệt + video giữ sửa được) không có chương thật nào để thử. */
const exitCode = [lifeWithContent, otherWithContent, outlineOnly, approvedWithVideo, held].every((total) => total > 0) ? EXIT_REACHED : EXIT_EMPTY;

console.log(`REACH_COUNT=${lifeWithContent} TOTAL=${lifeWithContent + otherWithContent} LIFE_WITH_CONTENT=${lifeWithContent} OTHER_WITH_CONTENT=${otherWithContent} HELD=${held} OUTLINE=${outlineOnly} APPROVED_WITH_VIDEO=${approvedWithVideo} SOURCE=prod-ro`);
process.exit(exitCode);
