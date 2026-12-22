import { sql } from "drizzle-orm";
import { db } from "@/db";
import { MAIN_ROLE_IDS } from "@/lib/crew/team-model";

/** Mã thoát khi có ít nhất một vai chính ở trạng thái Lỗi (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi không vai chính nào ở trạng thái Lỗi (reach trượt). */
const EXIT_EMPTY = 1;

/** Các vai chính, dạng danh sách SQL. */
const roleLiterals = MAIN_ROLE_IDS.map((role) => sql`${role}`);

/** Danh sách vai chính để ghép vào `in (...)`. */
const mainRoles = sql.join(roleLiterals, sql`, `);

/** Số vai chính mà lượt xong gần nhất trong 7 ngày là failed/returned — đúng phép chọn `outcomeByRole` (workforce-query.ts:59-67): finished_at trong 7 ngày và không ở tương lai, status done/returned/failed (không skipped), mới nhất theo finished_at rồi id (chỉ SELECT). */
const rows = await db().execute(sql`
  select count(*)::int as n from (
    select distinct on (role) role, status from crew_jobs
    where role in (${mainRoles})
      and finished_at >= now() - interval '7 days' and finished_at <= now()
      and status in ('done','returned','failed')
    order by role, finished_at desc, id desc
  ) latest where status in ('failed','returned')`);
/** Kết quả đếm. */
const [{ n: withError }] = rows as unknown as { n: number }[];

console.log(`REACH_COUNT=${withError} TOTAL=${MAIN_ROLE_IDS.length} SOURCE=prod-ro`);
/** Mã thoát theo kết quả đếm. */
const exitCode = withError > 0 ? EXIT_REACHED : EXIT_EMPTY;

process.exit(exitCode);
