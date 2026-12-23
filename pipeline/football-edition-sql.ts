import { sql, type SQL } from "drizzle-orm";
import { EDITION_KEY_PREFIX, EDITION_STOPPED_STATUSES } from "@/lib/football/constants/edition.constant";
import type { FootballSlot } from "@/lib/football/edition";
import type { FootballEditionStatus } from "@/lib/football/enums/FootballEditionStatus.enum";

/** Đồng hồ thật của DB (không đứng yên trong giao dịch) tính bằng mili giây; mọi so sánh lease và hạn dùng nó. */
export const dbNowMs = sql`floor(extract(epoch from clock_timestamp()) * 1000)::bigint`;

/** Tiền tố khoá của mọi khung thuộc một bộ. */
export const seriesPrefix = (seriesId: number) => `${EDITION_KEY_PREFIX}${seriesId}:`;

/** Khoá app_settings của một khung. */
export function footballEditionKey({ seriesId, slot }: { seriesId: number; slot: Pick<FootballSlot, "date" | "edition"> }): string {
  const prefix = seriesPrefix(seriesId);
  const key = `${prefix}${slot.date}:${slot.edition}`;

  return key;
}

/** Danh sách tham số cho `in (...)`. */
export function statusList(statuses: readonly FootballEditionStatus[]): SQL {
  const params = statuses.map((status) => sql`${status}`);

  return sql.join(params, sql`, `);
}

/** Chỉ job đang giữ, khung chưa dừng và còn hạn dựng mới được ghi. */
export function claimFence({ key, token }: { key: string; token: string }): SQL {
  const stopped = statusList(EDITION_STOPPED_STATUSES);

  return sql`key = ${key} and value->>'token' = ${token} and value->>'status' not in (${stopped})
    and (value->>'expiresAtMs')::bigint > ${dbNowMs}`;
}
