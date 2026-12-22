import { sql } from "drizzle-orm";
import { db } from "@/db";
import { MAIN_ROLE_IDS } from "@/lib/crew/team-model";

/** Mã thoát khi lưới Đội AI có vai chính với dữ liệu 7 ngày (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi không vai chính nào có việc trong 7 ngày (reach trượt). */
const EXIT_EMPTY = 1;

/** Các vai chính, dạng danh sách SQL. */
const roleLiterals = MAIN_ROLE_IDS.map((role) => sql`${role}`);

/** Danh sách vai chính để ghép vào `in (...)`. */
const mainRoles = sql.join(roleLiterals, sql`, `);

/** Số vai chính có ít nhất một lượt crew_jobs trong 7 ngày — thẻ vai hiện việc xong/lỗi/điểm thật (chỉ SELECT). */
const rows = await db().execute(sql`select count(distinct role)::int as n from crew_jobs where role in (${mainRoles}) and started_at >= now() - interval '7 days'`);
/** Kết quả đếm. */
const [{ n: activeRoles }] = rows as unknown as { n: number }[];

console.log(`REACH_COUNT=${activeRoles} TOTAL=${MAIN_ROLE_IDS.length} SOURCE=prod-ro`);
/** Mã thoát theo kết quả đếm. */
const exitCode = activeRoles > 0 ? EXIT_REACHED : EXIT_EMPTY;

process.exit(exitCode);
