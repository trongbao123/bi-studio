import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { WEB_ARTIST_ITEM_PREFIX, WEB_ARTIST_LEASE_MS, WEB_ARTIST_LEASE_PREFIX } from "./constants/web-artist.constant";
import { WebArtistItemStatus } from "./enums/WebArtistItemStatus.enum";
import type { WebArtistStore } from "./queue.types";
import { webArtistDispatchKey, webArtistItemKey, webArtistLeaseKey } from "./web-artist";
import type { WebArtistItem } from "./web-artist.types";

/**
 * Điều kiện khoá bắt đầu bằng tiền tố (không dùng LIKE vì `_` là ký tự đại diện).
 * @param prefix - tiền tố khoá
 * @returns điều kiện SQL
 */
function keyStartsWith(prefix: string) {
  return sql`starts_with(${appSettings.key}, ${prefix})`;
}

/**
 * Điều kiện khoá bắt đầu bằng tiền tố của một video.
 * @param prefix - tiền tố loại khoá
 * @param videoId - video
 * @returns điều kiện SQL
 */
function videoKeyStartsWith(prefix: string, videoId: number) {
  return keyStartsWith(`${prefix}${videoId}:`);
}

/** Kho hàng vẽ trên bảng `app_settings`: mỗi mục một dòng, mỗi lease một dòng, mỗi khoá dispatch một dòng. */
export const databaseWebArtistStore: WebArtistStore = {
  async listItems(videoIds) {
    const rows = await db().select({ value: appSettings.value }).from(appSettings).where(keyStartsWith(WEB_ARTIST_ITEM_PREFIX));
    const items = rows.map((row) => row.value as WebArtistItem);
    if (!videoIds) {
      return items;
    }

    return items.filter((item) => videoIds.includes(item.videoId));
  },

  async findImageItem(videoId, file) {
    const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, webArtistItemKey(videoId, file)));
    if (!row) {
      return null;
    }

    return row.value as WebArtistItem;
  },

  async upsertItems(items) {
    const now = new Date();
    for (const item of items) {
      const key = webArtistItemKey(item.videoId, item.file);
      await db().insert(appSettings).values({ key, value: item, updatedAt: now })
        .onConflictDoUpdate({ target: appSettings.key, set: { value: item, updatedAt: now } });
    }
  },

  async deleteItems(videoId, files) {
    for (const file of files) {
      await db().delete(appSettings).where(eq(appSettings.key, webArtistItemKey(videoId, file)));
      await db().delete(appSettings).where(eq(appSettings.key, webArtistLeaseKey(videoId, file)));
    }
  },

  async markDone(videoId, file, assetId) {
    const key = webArtistItemKey(videoId, file);
    const isPending = sql`${appSettings.value}->>'status' = ${WebArtistItemStatus.Pending}`;
    const doneValue = sql`${appSettings.value} || ${JSON.stringify({ status: WebArtistItemStatus.Done, assetId })}::jsonb`;
    const updated = await db().update(appSettings).set({ value: doneValue, updatedAt: new Date() })
      .where(and(eq(appSettings.key, key), isPending)).returning({ key: appSettings.key });

    await db().delete(appSettings).where(eq(appSettings.key, webArtistLeaseKey(videoId, file)));

    return updated.length > 0;
  },

  async recordFailure(videoId, file, lastError) {
    const isPending = sql`${appSettings.value}->>'status' = ${WebArtistItemStatus.Pending}`;
    const nextAttempts = sql`coalesce((${appSettings.value}->>'attempts')::int, 0) + 1`;
    const failedValue = sql`${appSettings.value} || jsonb_build_object('attempts', ${nextAttempts}, 'lastError', ${lastError}::text)`;
    const updated = await db().update(appSettings).set({ value: failedValue, updatedAt: new Date() })
      .where(and(eq(appSettings.key, webArtistItemKey(videoId, file)), isPending)).returning({ key: appSettings.key });

    return updated.length > 0;
  },

  async tryClaimLease(videoId, file, now) {
    const staleBefore = new Date(now.getTime() - WEB_ARTIST_LEASE_MS);
    const claimed = await db().insert(appSettings)
      .values({ key: webArtistLeaseKey(videoId, file), value: { claimedAt: now.toISOString() }, updatedAt: now })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: { claimedAt: now.toISOString() }, updatedAt: now },
        setWhere: sql`${appSettings.updatedAt} < ${staleBefore.toISOString()}`,
      })
      .returning({ key: appSettings.key });

    return claimed.length > 0;
  },

  async refreshLease(videoId, file, now) {
    const key = webArtistLeaseKey(videoId, file);
    await db().insert(appSettings).values({ key, value: { claimedAt: now.toISOString() }, updatedAt: now })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: { claimedAt: now.toISOString() }, updatedAt: now } });
  },

  async claimDispatchLock(videoId) {
    const claimed = await db().insert(appSettings)
      .values({ key: webArtistDispatchKey(videoId), value: { claimedAt: new Date().toISOString() } })
      .onConflictDoNothing()
      .returning({ key: appSettings.key });

    return claimed.length > 0;
  },

  async releaseDispatchLock(videoId) {
    await db().delete(appSettings).where(eq(appSettings.key, webArtistDispatchKey(videoId)));
  },

  async deleteVideo(videoId) {
    await db().delete(appSettings).where(videoKeyStartsWith(WEB_ARTIST_ITEM_PREFIX, videoId));
    await db().delete(appSettings).where(videoKeyStartsWith(WEB_ARTIST_LEASE_PREFIX, videoId));
    await db().delete(appSettings).where(eq(appSettings.key, webArtistDispatchKey(videoId)));
  },
};
