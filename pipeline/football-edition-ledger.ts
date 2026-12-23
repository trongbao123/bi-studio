import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { series } from "@/db/schema";
import { EDITION_HISTORY_LOOKBACK_MS, EDITION_SILENCE_MS, EDITION_SINCE_PREFIX } from "@/lib/football/constants/edition.constant";
import { footballSlot, vietnamDate } from "@/lib/football/edition";
import type { FootballOutage } from "@/lib/football/edition-notice";
import { parseFootballEdition, type FootballEditionEntry } from "@/lib/football/edition-record";
import type { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { seriesPrefix } from "./football-edition-sql";

/** Khung đọc được và khoá của bản ghi hỏng. */
export interface StoredFootballEditions {
  entries: FootballEditionEntry[];
  corruptKeys: Set<string>;
}

function readEntry({ key, value }: { key: string; value: unknown }): FootballEditionEntry | null {
  const [date, editionText] = key.split(":").slice(2);
  const edition = editionText as FootballEdition;
  try {
    footballSlot({ date, edition });
    const record = parseFootballEdition({ key, value });

    return { key, date, edition, record };
  } catch (error) {
    console.warn(`⚠ Bỏ qua bản ghi khung hỏng ${key}`, error);

    return null;
  }
}

/**
 * Khung của một bộ trong cửa sổ đọc; bản ghi hỏng được tách riêng theo khoá, không làm hỏng khung khác.
 * @param query - bộ và giờ DB
 * @returns khung đọc được và khoá hỏng
 */
export async function listFootballEditions({ seriesId, nowMs }: { seriesId: number; nowMs: number }): Promise<StoredFootballEditions> {
  const prefix = seriesPrefix(seriesId);
  const earliestMs = nowMs - EDITION_HISTORY_LOOKBACK_MS;
  const earliest = vietnamDate(earliestMs);
  const rows = await db().execute(sql`
    select key, value from app_settings
    where starts_with(key, ${prefix}) and split_part(key, ':', 3) >= ${earliest} and split_part(key, ':', 5) = ''
    order by key`);
  const entries: FootballEditionEntry[] = [];
  const corruptKeys = new Set<string>();
  for (const row of rows) {
    const key = String(row.key);
    const entry = readEntry({ key, value: row.value });
    if (entry) {
      entries.push(entry);
    } else {
      corruptKeys.add(key);
    }
  }

  return { entries, corruptKeys };
}

/** Kênh và cờ tự chạy của bộ. */
export async function readFootballSeries(seriesId: number) {
  const [owner] = await db().select({ channel: series.channel, autopilot: series.autopilot }).from(series).where(eq(series.id, seriesId));

  return owner ?? null;
}

/** Các mốc dùng để báo lỡ sau khi ghi nhịp này. */
export interface FootballTickState {
  sinceMs: number;
  comedySinceMs: number | null;
  outage: FootballOutage | null;
}

interface TickMark {
  seriesId: number;
  nowMs: number;
  comedy: boolean;
}

function outageOf({ fromMs, toMs }: { fromMs: unknown; toMs: unknown }): FootballOutage | null {
  const known = typeof fromMs === "number" && typeof toMs === "number";

  return known ? { fromMs, toMs } : null;
}

/**
 * Ghi một nhịp của bộ đang tự chạy. Nghỉ lâu hơn một ngày thì dời mốc tới bây giờ và nhớ khoảng nghỉ để báo gộp;
 * tập hài có mốc riêng từ nhịp đầu tiên bật.
 * @param mark - bộ, giờ DB và cờ tập hài
 * @returns mốc báo lỡ của bản tin, của tập hài và khoảng nghỉ gần nhất
 */
export async function markFootballTick({ seriesId, nowMs, comedy }: TickMark): Promise<FootballTickState> {
  const key = `${EDITION_SINCE_PREFIX}${seriesId}`;
  const now = sql`${nowMs}::bigint`;
  const silent = sql`${now} - coalesce((app_settings.value->>'lastTickMs')::numeric, ${now}) > ${EDITION_SILENCE_MS}::bigint`;
  const rows = await db().execute(sql`
    insert into app_settings (key, value, updated_at)
    values (${key}, jsonb_build_object('sinceMs', ${now}, 'lastTickMs', ${now}, 'comedySinceMs', case when ${comedy}::boolean then ${now} end), now())
    on conflict (key) do update set updated_at = now(), value = app_settings.value || jsonb_build_object(
      'lastTickMs', ${now},
      'sinceMs', case when ${silent} then to_jsonb(${now}) else app_settings.value->'sinceMs' end,
      'outageFromMs', case when ${silent} then app_settings.value->'lastTickMs' else app_settings.value->'outageFromMs' end,
      'outageToMs', case when ${silent} then to_jsonb(${now}) else app_settings.value->'outageToMs' end,
      'comedySinceMs', case when not ${comedy}::boolean then null when ${silent} then ${now}
        else coalesce((app_settings.value->>'comedySinceMs')::bigint, ${now}) end)
    returning value`);
  const stored = rows[0]?.value as Record<string, unknown>;
  const sinceMs = Number(stored.sinceMs);
  const comedySinceMs = typeof stored.comedySinceMs === "number" ? stored.comedySinceMs : null;
  const outage = outageOf({ fromMs: stored.outageFromMs, toMs: stored.outageToMs });

  return { sinceMs, comedySinceMs, outage };
}

/** Xoá mốc khi bộ tắt tự chạy, để lúc bật lại không báo lỡ cho quãng đã tắt. */
export async function clearFootballEnabledSince(seriesId: number): Promise<void> {
  const key = `${EDITION_SINCE_PREFIX}${seriesId}`;
  await db().execute(sql`delete from app_settings where key = ${key}`);
}
