import { sql } from "drizzle-orm";
import { db } from "@/db";
import { EDITION_LEASE_MS, EDITION_MAX_ATTEMPTS, EDITION_NOTICE_RETRY_MS, EDITION_STALLED_REASON } from "@/lib/football/constants/edition.constant";
import { FootballEditionStatus } from "@/lib/football/enums/FootballEditionStatus.enum";
import { closedStatuses, dbNowMs, seriesPrefix } from "./football-edition-sql";

/** Đóng khung mà lượt thử cuối đã im quá lease. */
export async function closeExhaustedEditions(seriesId: number): Promise<void> {
  const patchJson = JSON.stringify({ status: FootballEditionStatus.FAILED, token: null, reason: EDITION_STALLED_REASON });
  const prefix = seriesPrefix(seriesId);
  const closed = closedStatuses();
  await db().execute(sql`
    update app_settings set updated_at = now(), value = value || ${patchJson}::jsonb
    where starts_with(key, ${prefix}) and value->>'status' not in (${closed}, ${FootballEditionStatus.FAILED}) and (value->>'attempts')::int >= ${EDITION_MAX_ATTEMPTS}
      and (value->>'heartbeatAtMs')::bigint <= ${dbNowMs} - ${EDITION_LEASE_MS}::bigint
    returning key`);
}

/** Đánh dấu expired mọi khung quá hạn chưa dựng xong; khung hết lượt còn chờ báo thì để báo trước. */
export async function expireFootballEditions(seriesId: number): Promise<void> {
  const patchJson = JSON.stringify({ status: FootballEditionStatus.EXPIRED, token: null });
  const prefix = seriesPrefix(seriesId);
  const closed = closedStatuses();
  await db().execute(sql`
    update app_settings set updated_at = now(), value = value || ${patchJson}::jsonb
    where starts_with(key, ${prefix}) and value->>'status' not in (${closed}) and (value->>'expiresAtMs')::bigint <= ${dbNowMs}
      and not (value->>'status' = ${FootballEditionStatus.FAILED} and (value->>'attempts')::int >= ${EDITION_MAX_ATTEMPTS} and value->>'notified' = 'false'
        and (value->>'expiresAtMs')::bigint > ${dbNowMs} - ${EDITION_NOTICE_RETRY_MS}::bigint)
    returning key`);
}

/**
 * Giành mọi tin chưa báo (bỏ khung, hết lượt) bằng một câu UPDATE, nên nhiều nhịp chạy cùng lúc vẫn chỉ một nơi gửi.
 * @param seriesId - bộ bóng đá
 * @returns các khung nơi này phải gửi tin
 */
export async function takeFootballNotices(seriesId: number) {
  const patchJson = JSON.stringify({ notified: true });
  const prefix = seriesPrefix(seriesId);
  const rows = await db().execute(sql`
    update app_settings set updated_at = now(), value = value || ${patchJson}::jsonb
    where starts_with(key, ${prefix}) and value->>'notified' = 'false'
      and (value->>'status' = ${FootballEditionStatus.SKIPPED} or (value->>'status' = ${FootballEditionStatus.FAILED} and (value->>'attempts')::int >= ${EDITION_MAX_ATTEMPTS}))
      and (value->>'expiresAtMs')::bigint > ${dbNowMs} - ${EDITION_NOTICE_RETRY_MS}::bigint
    returning key, value`);

  return [...rows];
}

/** Trả tin về hàng chờ khi gửi không tới, để nhịp sau gửi lại. */
export async function releaseFootballNotice(key: string): Promise<void> {
  const patchJson = JSON.stringify({ notified: false });
  await db().execute(sql`update app_settings set updated_at = now(), value = value || ${patchJson}::jsonb where key = ${key}`);
}
