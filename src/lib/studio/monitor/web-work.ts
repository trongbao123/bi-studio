import { WebTextStatus } from "@/lib/web-text/enums/WebTextStatus.enum";
import type { WebTextRecord } from "@/lib/web-text/web-text.types";
import { WEB_ARTIST_PENDING_MESSAGE } from "@/lib/web-artist/constants/web-artist.constant";
import { WebArtistItemStatus } from "@/lib/web-artist/enums/WebArtistItemStatus.enum";
import type { WebArtistItem } from "@/lib/web-artist/web-artist.types";
import type { WebArtFacts, WebTextFacts } from "./monitor.types";

/** Một dòng `app_settings` kèm lần ghi cuối. */
export interface SettingRow<Value> {
  /** Nội dung. */
  value: Value;
  /** Lần ghi cuối. */
  updatedAt: Date;
}

function inOrder(rows: SettingRow<WebArtistItem>[]): Date[] {
  const moments = rows.map((row) => row.updatedAt);

  return moments.toSorted((left, right) => left.getTime() - right.getTime());
}

function toArtFacts(rows: SettingRow<WebArtistItem>[]): WebArtFacts {
  const isDone = ({ value }: SettingRow<WebArtistItem>) => value.status === WebArtistItemStatus.Done;
  const doneAt = rows.filter(isDone).map((row) => row.updatedAt);
  const pending = rows.filter((row) => !isDone(row));
  const worst = pending.toSorted((left, right) => right.value.attempts - left.value.attempts).at(0);
  const moments = inOrder(rows);
  const pendingMoments = inOrder(pending);
  const activityAt = moments.at(-1) ?? new Date(0);
  const pendingSince = pendingMoments.at(0) ?? activityAt;

  return { done: doneAt.length, total: rows.length, attempts: worst?.value.attempts ?? 0, lastError: worst?.value.lastError ?? "", doneAt, pendingSince, activityAt };
}

/**
 * @param rows - mọi mục vẽ trên trình duyệt
 * @returns tình hình vẽ theo video
 */
export function artByVideo(rows: SettingRow<WebArtistItem>[]): Map<number, WebArtFacts> {
  const groups = Map.groupBy(rows, (row) => row.value.videoId);
  const facts = [...groups].map(([videoId, items]) => [videoId, toArtFacts(items)] as const);

  return new Map(facts);
}

/**
 * @param rows - bản ghi việc chữ
 * @returns việc chữ còn chờ theo video
 */
export function textByVideo(rows: SettingRow<WebTextRecord>[]): Map<number, WebTextFacts> {
  const pending = rows.filter(({ value }) => value.status === WebTextStatus.Pending);
  const toEntry = ({ value, updatedAt }: SettingRow<WebTextRecord>) => {
    const waiting = { lastError: value.lastError, activityAt: updatedAt, pendingSince: new Date(value.createdAt) };

    return [value.videoId, waiting] as const;
  };
  const facts = pending.map(toEntry);

  return new Map(facts);
}

/**
 * Chủ kênh đã đổi AI vẽ sang nguồn khác thì lời "chờ vẽ trên trình duyệt" còn lưu trên video không còn đúng.
 * @param input - lỗi đang lưu và web có đang đứng đầu cài đặt AI vẽ không
 * @returns lỗi còn hiệu lực
 */
export function withoutStaleArtWait({ error, isWebPrimary }: { error: string | null; isWebPrimary: boolean }): string | null {
  const isArtWait = error?.startsWith(WEB_ARTIST_PENDING_MESSAGE) ?? false;
  const isStale = isArtWait && !isWebPrimary;

  return isStale ? null : error;
}
