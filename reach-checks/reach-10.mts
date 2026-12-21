import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { LIFE_GENRE } from "@/lib/story/life";
import { appendLifeTimestampLines, lifeTimestampLines, storedLifeTimestamps } from "@/lib/story/life-publication-meta";

/** Mã thoát khi có mô tả chuyện đời còn giữ mục lục (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi không mô tả nào còn giữ mục lục (reach trượt). */
const EXIT_EMPTY = 1;

/** Mô tả của mọi video thuộc truyện đời; transaction READ ONLY nên DB từ chối mọi câu ghi dù chuỗi kết nối có quyền owner. */
const rows = await db().transaction(async transaction => {
  await transaction.execute(sql`SET TRANSACTION READ ONLY`);
  const found = await transaction
    .select({ description: sql<string>`${videos.meta}->>'description'` })
    .from(videos)
    .innerJoin(chapters, eq(videos.chapterId, chapters.id))
    .innerJoin(series, eq(chapters.seriesId, series.id))
    .where(sql`${series.genre} = ${LIFE_GENRE} and coalesce(${videos.meta}->>'description', '') <> ''`);

  return found;
});

/**
 * Mô tả còn giữ mục lục sau khi gỡ mục lục cũ và chèn lại đúng luật của `appendLifeTimestampLines` (đủ mốc, tên thật, trần byte).
 * @param row - Hàng chứa mô tả đã đăng của một video.
 * @returns true khi mục lục được giữ.
 */
const keepsChapters = ({ description }: { description: string }) => {
  const isTimestampLine = (line: string) => storedLifeTimestamps(line).length > 0;
  const body = description.split(/\r?\n/u).filter(line => !isTimestampLine(line)).join("\n");
  const lines = lifeTimestampLines(storedLifeTimestamps(description));
  const kept = appendLifeTimestampLines({ description: body, lines }) !== body;

  return kept;
};

/** Số mô tả chuyện đời còn giữ mục lục. */
const reached = rows.filter(keepsChapters).length;

/** Mã thoát theo kết quả đếm. */
const exitCode = reached > 0 ? EXIT_REACHED : EXIT_EMPTY;

console.log(`REACH_COUNT=${reached} TOTAL=${rows.length} SOURCE=prod-ro`);
process.exit(exitCode);
