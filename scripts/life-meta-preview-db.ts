import postgres from "postgres";
import { drizzle } from "drizzle-orm/pg-proxy";
import * as schema from "@/db/schema";

/** Pool riêng cho các lệnh SELECT của tiến trình dựng thử. */
const databaseUrl = process.env.DB_URL?.trim() || process.env.DATABASE_URL;

/** Kết nối có giới hạn để nhường pool cho tác vụ xuất bản. */
const client = databaseUrl ? postgres(databaseUrl, { prepare: false, max: 2, connect_timeout: 15 }) : undefined;

/** Pooler có thể bỏ qua startup options. Mỗi truy vấn mở một transaction READ ONLY thực. */
const previewDatabase = drizzle(async (statement, parameters, method) => {
  if (!client) {
    throw new Error("Preview cần DATABASE_URL trong .env.local.");
  }
  if (!/^\s*select\b/i.test(statement)) {
    throw new Error("Preview chỉ cho phép đọc dữ liệu.");
  }

  const rows = await client.begin("read only", transaction => {
    const query = transaction.unsafe(statement, parameters);
    return method === "execute" ? query : query.values();
  });

  return { rows };
}, { schema });

/** Module thay thế @/db khi chạy với tsconfig của preview. */
export function db() {
  return previewDatabase;
}

/** Đóng pool sau khi các bước dựng hoặc báo lỗi hoàn tất. */
export async function closePreviewDatabase() {
  await client?.end();
}
