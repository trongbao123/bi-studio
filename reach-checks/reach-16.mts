import postgres from "postgres";
import { OWNER_REWRITE_LEASE_MINUTES } from "@/lib/story/constants/owner-feedback.constant";

/** Mã thoát khi có chương Held sửa được (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi không chương nào đủ điều kiện (reach trượt). */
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

/** Số chương duyệt, có hồ sơ người kể, video duy nhất đang held chưa dựng (cùng vế với `editableHeldChapter`). */
const heldCount = await client
  .begin("read only", async transaction => {
    const [row] = await transaction<{ n: number }[]>`
      select count(*)::int as n from videos v
      join chapters c on c.id = v.chapter_id join series s on s.id = c.series_id
      where s.genre = 'Chuyện đời' and c.status = 'approved' and c.elder_profile is not null
        and v.status = 'held' and v.upload_status = 'none' and v.assets = '{}'::jsonb
        and v.youtube_video_id is null and v.youtube_short_id is null
        and v.meta->'compilation' is null and v.meta->'shortClip' is null
        and v.meta->>'slimRewriting' is distinct from 'true'
        and not exists (select 1 from videos o where o.chapter_id = c.id and o.id <> v.id)
        and not exists (select 1 from life_elder_rewrites q where q.chapter_id = c.id)
        and not exists (select 1 from app_settings where key = 'ownerRewriteClaim:' || c.id::text and updated_at >= now() - make_interval(mins => ${OWNER_REWRITE_LEASE_MINUTES}::integer))`;

    return row?.n ?? 0;
  })
  .finally(() => client.end());

/** Mã thoát theo kết quả đếm. */
const exitCode = heldCount > 0 ? EXIT_REACHED : EXIT_EMPTY;

console.log(`REACH_COUNT=${heldCount} SOURCE=prod-ro`);
process.exit(exitCode);
