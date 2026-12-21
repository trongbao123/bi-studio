import postgres from "postgres";
import { LIFE_GENRE } from "@/lib/story/life";
import { appendLifeTimestampLines, lifeTimestampLines, storedLifeTimestamps } from "@/lib/story/life-publication-meta";

/** Mã thoát khi có mô tả chuyện đời còn giữ mục lục (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi không mô tả nào còn giữ mục lục (reach trượt). */
const EXIT_EMPTY = 1;

/** Chuỗi kết nối cùng thứ tự ưu tiên với `src/db/index.ts`; chỉ đọc từ env, không in ra. */
const connectionUrl = process.env.DB_URL ?? process.env.DATABASE_URL ?? "";

/** Mã thoát BLOCKED theo quy ước reach-checks khi thiếu nguồn dữ liệu. */
const EXIT_BLOCKED = 77;

if (!connectionUrl) {
  console.log("BLOCKED: thiếu DB_URL/DATABASE_URL (DB prod chỉ đọc)");
  process.exit(EXIT_BLOCKED);
}

/** Kết nối một-kết-nối cho transaction READ ONLY (postgres-js chỉ cho `begin` khi `max: 1`). */
const client = postgres(connectionUrl, { max: 1, prepare: false, ssl: "require" });

/** Mô tả của mọi video thuộc truyện đời; transaction READ ONLY nên DB từ chối mọi câu ghi dù chuỗi kết nối có quyền owner. */
const rows = await client
  .begin("read only", async transaction => {
    const found = await transaction<{ description: string }[]>`
      select v.meta->>'description' as description
      from videos v
      join chapters c on c.id = v.chapter_id
      join series s on s.id = c.series_id
      where s.genre = ${LIFE_GENRE} and coalesce(v.meta->>'description', '') <> ''`;

    return found;
  })
  .finally(() => client.end());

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
