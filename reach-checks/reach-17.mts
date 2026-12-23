import postgres from "postgres";

/** Mã thoát khi có video Chuyện đời chưa có bản xuất (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi không video nào chưa có bản xuất (reach trượt). */
const EXIT_EMPTY = 1;

/** Mã thoát BLOCKED theo quy ước reach-checks khi thiếu nguồn dữ liệu. */
const EXIT_BLOCKED = 77;

/** Chuỗi kết nối cùng thứ tự ưu tiên với `src/db/index.ts`; chỉ đọc từ env, không in ra. */
const connectionUrl = process.env.DB_URL ?? process.env.DATABASE_URL ?? "";

if (!connectionUrl) {
  console.log("BLOCKED: thiếu DB_URL/DATABASE_URL (DB prod chỉ đọc)");
  process.exit(EXIT_BLOCKED);
}

/** Kết nối một-kết-nối cho transaction READ ONLY. */
const client = postgres(connectionUrl, { max: 1, prepare: false, ssl: "require" });

/** Số video Chuyện đời có assets rỗng (chưa có bản xuất nên chưa có đoạn nào để dựng timeline). */
const noSourceCount = await client
  .begin("read only", async transaction => {
    const [row] = await transaction<{ n: number }[]>`
      select count(*)::int as n from videos v
      join chapters c on c.id = v.chapter_id join series s on s.id = c.series_id
      where s.genre = 'Chuyện đời' and v.assets = '{}'::jsonb and v.youtube_video_id is null`;

    return row?.n ?? 0;
  })
  .finally(() => client.end());

/** Mã thoát theo kết quả đếm. */
const exitCode = noSourceCount > 0 ? EXIT_REACHED : EXIT_EMPTY;

console.log(`REACH_COUNT=${noSourceCount} SOURCE=prod-ro`);
process.exit(exitCode);
