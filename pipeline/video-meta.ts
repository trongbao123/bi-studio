// Ghi từng phần cột `videos.meta` ngay trong SQL — không đọc rồi ghi đè nên không làm mất trường của job khác.
import { sql } from "drizzle-orm";
import { videos } from "@/db/schema";

/** Giá trị cột `videos.meta` sau khi gộp thêm `patch` (khoá có giá trị `null` được ghi `null`). */
export function metaPatchSql(patch: Record<string, unknown>) {
  return sql`coalesce(${videos.meta}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb`;
}

/** Giá trị cột `videos.meta` sau khi bỏ hẳn các khoá `keys`. */
export function metaWithoutKeysSql(keys: readonly string[]) {
  return keys.reduce((meta, key) => sql`${meta} - ${key}::text`, sql`coalesce(${videos.meta}, '{}'::jsonb)`);
}
