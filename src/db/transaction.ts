import { drizzle } from "drizzle-orm/postgres-js";
import { db } from "./index";
import * as schema from "./schema";

type TransactionWork<T> = (connection: ReturnType<typeof db>) => Promise<T>;

/** Khóa kết nối trước BEGIN để dùng được giao dịch trên pool không bật pipelining. */
export async function withReservedTransaction<T>(work: TransactionWork<T>): Promise<T> {
  const pool = db().$client;
  const reserved = await pool.reserve();
  try {
    await reserved`BEGIN`;
    try {
      // ReservedSql dùng cùng parser với pool nhưng postgres-js không gắn trường options lúc chạy.
      const connection = drizzle(Object.assign(reserved, { options: pool.options }), { schema });
      const result = await work(connection);
      await reserved`COMMIT`;
      return result;
    } catch (error) {
      await reserved`ROLLBACK`.catch((rollbackError: unknown) => console.warn("Không rollback được giao dịch:", rollbackError));
      throw error;
    }
  } finally {
    reserved.release();
  }
}
