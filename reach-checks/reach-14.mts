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

/** Số vai chính mà lượt hoàn tất gần nhất là failed/returned — đúng điều kiện `roleStatus` → Lỗi và mục "Cần xử lý" (chỉ SELECT). */
const rows = await db().execute(sql`
  select count(*)::int as n from (
    select distinct on (role) role, status from crew_jobs
    where role in (${mainRoles}) and status in ('done','returned','failed','skipped')
    order by role, id desc
  ) latest where status in ('failed','returned')`);
/** Kết quả đếm. */
const [{ n: withError }] = rows as unknown as { n: number }[];

console.log(`REACH_COUNT=${withError} TOTAL=${MAIN_ROLE_IDS.length} SOURCE=prod-ro`);
/** Mã thoát theo kết quả đếm. */
const exitCode = withError > 0 ? EXIT_REACHED : EXIT_EMPTY;

process.exit(exitCode);
