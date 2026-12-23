import { sql, type SQL } from "drizzle-orm";
import { EDITION_CLOSED_STATUSES, EDITION_KEY_PREFIX } from "@/lib/football/constants/edition.constant";

/** Đồng hồ của DB tính bằng mili giây; mọi so sánh lease và hạn dùng nó thay đồng hồ máy chạy job. */
export const dbNowMs = sql`floor(extract(epoch from now()) * 1000)::bigint`;

/** Tiền tố khoá của mọi khung thuộc một bộ. */
export const seriesPrefix = (seriesId: number) => `${EDITION_KEY_PREFIX}${seriesId}:`;

/** Danh sách tham số cho `in (...)` gồm các trạng thái kết thúc. */
export function closedStatuses(): SQL {
  const params = EDITION_CLOSED_STATUSES.map((status) => sql`${status}`);

  return sql.join(params, sql`, `);
}

/** Chỉ job đang giữ, khung chưa kết thúc và còn hạn mới được ghi. */
export function claimFence({ key, token }: { key: string; token: string }): SQL {
  const closed = closedStatuses();

  return sql`key = ${key} and value->>'token' = ${token} and value->>'status' not in (${closed})
    and (value->>'expiresAtMs')::bigint > ${dbNowMs}`;
}
