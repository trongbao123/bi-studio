import { notInArray } from "drizzle-orm";
import { db } from "@/db";
import { series } from "@/db/schema";
import { ACTIVE_CHANNELS } from "@/lib/story-flow/board";

/**
 * Số kênh đã dừng (kênh có bộ truyện mà không nằm trong các kênh đang chạy).
 * @returns số kênh
 */
export async function countPausedChannels(): Promise<number> {
  const rows = await db().selectDistinct({ channel: series.channel }).from(series).where(notInArray(series.channel, [...ACTIVE_CHANNELS]));

  return rows.length;
}
