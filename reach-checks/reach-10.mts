import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { LIFE_GENRE } from "@/lib/story/life";
import { publishableChapterLines } from "@/lib/story/life-seo";
import { lifeTimestampLines, storedLifeTimestamps } from "@/lib/story/life-publication-meta";

/** Mã thoát khi có mô tả chuyện đời còn giữ mục lục (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi không mô tả nào còn giữ mục lục (reach trượt). */
const EXIT_EMPTY = 1;

/** Mô tả của mọi video thuộc truyện đời, chỉ SELECT. */
const rows = await db()
  .select({ description: sql<string>`${videos.meta}->>'description'` })
  .from(videos)
  .innerJoin(chapters, eq(videos.chapterId, chapters.id))
  .innerJoin(series, eq(chapters.seriesId, series.id))
  .where(sql`${series.genre} = ${LIFE_GENRE} and coalesce(${videos.meta}->>'description', '') <> ''`);

/**
 * Mô tả còn giữ mục lục sau khi nhãn có dấu vết sản xuất đổi thành "Phần N", đúng luật `publishableChapterLines`.
 * @param row - Hàng chứa mô tả đã đăng của một video.
 * @returns true khi mục lục còn nguyên.
 */
const keepsChapters = ({ description }: { description: string }) => {
  const lines = lifeTimestampLines(storedLifeTimestamps(description));
  const kept = publishableChapterLines(lines).length > 0;

  return kept;
};
/** Số mô tả chuyện đời còn giữ mục lục. */
const reached = rows.filter(keepsChapters).length;

/** Mã thoát theo kết quả đếm. */
const exitCode = reached > 0 ? EXIT_REACHED : EXIT_EMPTY;

console.log(`REACH_COUNT=${reached} TOTAL=${rows.length} SOURCE=prod-ro`);
process.exit(exitCode);
