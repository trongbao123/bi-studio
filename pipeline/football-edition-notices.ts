import { EDITION_HISTORY_LOOKBACK_MS, EDITION_OUTAGE_SUFFIX } from "@/lib/football/constants/edition.constant";
import { vietnamDate, type FootballSlot } from "@/lib/football/edition";
import { footballCorruptNotice, footballNoticeSlots, footballOutageNotice, footballSlotNotice, type FootballNotice } from "@/lib/football/edition-notice";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import type { FootballTickState, StoredFootballEditions } from "./football-edition-ledger";
import { footballEditionKey, seriesPrefix } from "./football-edition-sql";
import { settleFootballNotice, takeFootballNotice } from "./football-edition-sweep";

/** Nơi nhận tin báo; trả true khi tin đã tới. */
export type FootballNotify = (text: string) => Promise<boolean>;

interface Announcement {
  seriesId: number;
  stored: StoredFootballEditions;
  nowMs: number;
  tick: FootballTickState | null;
  comedy: boolean;
  notify: FootballNotify;
}

function sinceFor({ tick, slot }: { tick: FootballTickState | null; slot: FootballSlot }): number | null {
  if (!tick) {
    return null;
  }

  return slot.edition === FootballEdition.COMEDY ? tick.comedySinceMs : tick.sinceMs;
}

function noticeFor({ announcement, slot }: { announcement: Announcement; slot: FootballSlot }): FootballNotice | null {
  const { seriesId, stored, nowMs, tick } = announcement;
  const key = footballEditionKey({ seriesId, slot });
  if (stored.corruptKeys.has(key)) {
    const warning = footballCorruptNotice(key);

    return { key, text: warning };
  }

  const record = stored.entries.find((entry) => entry.key === key)?.record ?? null;
  const sinceMs = sinceFor({ tick, slot });
  const text = footballSlotNotice({ key, slot, record, nowMs, sinceMs });

  return text ? { key, text } : null;
}

function outageNotice({ seriesId, tick, nowMs }: Announcement): FootballNotice | null {
  const outage = tick?.outage;
  if (!outage || nowMs - outage.toMs >= EDITION_HISTORY_LOOKBACK_MS) {
    return null;
  }

  const prefix = seriesPrefix(seriesId);
  const endDate = vietnamDate(outage.toMs);
  const key = `${prefix}${endDate}${EDITION_OUTAGE_SUFFIX}`;
  const text = footballOutageNotice(outage);

  return { key, text };
}

async function deliver({ notify, text }: { notify: FootballNotify; text: string }): Promise<boolean> {
  try {
    return await notify(text);
  } catch (error) {
    console.warn("⚠ Không gửi được tin báo bóng đá", error);

    return false;
  }
}

/**
 * Gửi một tin đúng một lần theo khoá; gửi hỏng thì lượt sau gửi lại.
 * @param notice - khoá, nội dung và nơi nhận
 */
export async function sendFootballNoticeOnce({ key, text, notify }: FootballNotice & { notify: FootballNotify }): Promise<void> {
  if (await takeFootballNotice(key)) {
    const delivered = await deliver({ notify, text });
    await settleFootballNotice({ key, delivered });
  }
}

/** Gửi mọi tin còn nợ, mỗi khung một lần dù nhiều nhịp chạy cùng lúc. */
export async function announceFootballNotices(announcement: Announcement): Promise<void> {
  const { nowMs, comedy, notify } = announcement;
  const slots = footballNoticeSlots({ nowMs, comedy });
  const slotNotices = slots.map((slot) => noticeFor({ announcement, slot }));
  const owed = [outageNotice(announcement), ...slotNotices];
  for (const notice of owed) {
    if (notice) {
      await sendFootballNoticeOnce({ ...notice, notify });
    }
  }
}
