import { sql } from "drizzle-orm";
import { db } from "@/db";

/** Số ngày giữ nhật ký lượt gọi AI. */
export const CALL_LOG_RETENTION_DAYS = 30;

/** Số dòng tối đa giữ lại (mới nhất) dù chưa quá hạn. */
export const CALL_LOG_MAX_ROWS = 50_000;

/**
 * Xoá nhật ký quá `CALL_LOG_RETENTION_DAYS` ngày, rồi xoá phần vượt `CALL_LOG_MAX_ROWS` dòng mới nhất.
 * Chạy lặp lại được.
 * @returns tổng số dòng đã xoá (0 khi chưa cấu hình DB)
 */
export async function pruneCallLog(): Promise<number> {
  if (!process.env.DATABASE_URL && !process.env.DB_URL) return 0;

  const database = db();
  const expired = await database.execute(sql`delete from ai_call_log where at < now() - make_interval(days => ${CALL_LOG_RETENTION_DAYS})`);
  const overflow = await database.execute(sql`delete from ai_call_log where id <= (select id from ai_call_log order by id desc offset ${CALL_LOG_MAX_ROWS} limit 1)`);

  return expired.count + overflow.count;
}
