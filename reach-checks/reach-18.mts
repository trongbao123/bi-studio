import { sql } from "drizzle-orm";
import { db } from "@/db";

/** Mã thoát khi có video thoả điều kiện cảnh báo/giữ. */
const EXIT_REACHED = 0;

/** Mã thoát khi chưa video nào thoả điều kiện. */
const EXIT_EMPTY = 1;

/** Kết quả đếm (chỉ SELECT). */
const rows = await db().execute(sql`select
  count(*) filter (where jsonb_typeof(meta->'metadataIssues') = 'array' and jsonb_array_length(meta->'metadataIssues') > 0)::int as reached,
  count(*)::int as total
  from videos where youtube_video_id is null`);
/** Số video thoả điều kiện trên tổng video chưa lên YouTube. */
const [{ reached, total }] = rows as unknown as { reached: number; total: number }[];

console.log(`REACH_COUNT=${reached} TOTAL=${total} SOURCE=prod-ro`);
/** Mã thoát theo kết quả đếm. */
const exitCode = reached > 0 ? EXIT_REACHED : EXIT_EMPTY;

process.exit(exitCode);
