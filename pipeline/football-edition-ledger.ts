import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { series } from "@/db/schema";
import { EDITION_HISTORY_LOOKBACK_MS, EDITION_SINCE_PREFIX } from "@/lib/football/constants/edition.constant";
import { footballSlot, vietnamDate } from "@/lib/football/edition";
import { parseFootballEdition, type FootballEditionEntry } from "@/lib/football/edition-record";
import type { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { dbNowMs, seriesPrefix } from "./football-edition-sql";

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

/** Mốc bộ bắt đầu tự chạy; nhịp đầu tiên ghi mốc, các nhịp sau đọc lại. */
export async function readFootballEnabledSince(seriesId: number): Promise<number> {
  const key = `${EDITION_SINCE_PREFIX}${seriesId}`;
  const rows = await db().execute(sql`
    insert into app_settings (key, value, updated_at) values (${key}, jsonb_build_object('sinceMs', ${dbNowMs}), now())
    on conflict (key) do update set updated_at = app_settings.updated_at
    returning value->>'sinceMs' as since_ms`);

  return Number(rows[0]?.since_ms);
}

/** Xoá mốc khi bộ tắt tự chạy, để lúc bật lại không báo lỡ cho quãng đã tắt. */
export async function clearFootballEnabledSince(seriesId: number): Promise<void> {
  const key = `${EDITION_SINCE_PREFIX}${seriesId}`;
  await db().execute(sql`delete from app_settings where key = ${key}`);
}
