import type { FootballSlot } from "@/lib/football/edition";
import { footballCorruptNotice, footballNoticeSlots, footballSlotNotice, type FootballNotice } from "@/lib/football/edition-notice";
import type { StoredFootballEditions } from "./football-edition-ledger";
import { footballEditionKey } from "./football-edition-sql";
import { settleFootballNotice, takeFootballNotice } from "./football-edition-sweep";

/** Nơi nhận tin báo; trả true khi tin đã tới. */
export type FootballNotify = (text: string) => Promise<boolean>;

interface Announcement {
  seriesId: number;
  stored: StoredFootballEditions;
  nowMs: number;
  sinceMs: number | null;
  comedy: boolean;
  notify: FootballNotify;
}

function noticeFor({ announcement, slot }: { announcement: Announcement; slot: FootballSlot }): FootballNotice | null {
  const { seriesId, stored, nowMs, sinceMs } = announcement;
  const key = footballEditionKey({ seriesId, slot });
  if (stored.corruptKeys.has(key)) {
    const warning = footballCorruptNotice(key);

    return { key, text: warning };
  }

  const record = stored.entries.find((entry) => entry.key === key)?.record ?? null;
  const text = footballSlotNotice({ key, slot, record, nowMs, sinceMs });

  return text ? { key, text } : null;
}

async function deliver({ notify, text }: { notify: FootballNotify; text: string }): Promise<boolean> {
  try {
    return await notify(text);
  } catch (error) {
    console.warn("⚠ Không gửi được tin báo bóng đá", error);

    return false;
  }
}

/** Gửi mọi tin còn nợ, mỗi khung một lần dù nhiều nhịp chạy cùng lúc. */
export async function announceFootballNotices(announcement: Announcement): Promise<void> {
  const { nowMs, comedy, notify } = announcement;
  const slots = footballNoticeSlots({ nowMs, comedy });
  for (const slot of slots) {
    const notice = noticeFor({ announcement, slot });
    if (notice && (await takeFootballNotice(notice.key))) {
      const delivered = await deliver({ notify, text: notice.text });
      await settleFootballNotice({ key: notice.key, delivered });
    }
  }
}
