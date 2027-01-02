import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { TRUE_LIFE_SWITCH_KEY } from "@/lib/story/constants/true-life.constant";
import { isTrueLifeWriterOn } from "@/lib/story/true-life";

/**
 * Đọc công tắc máy tự viết chuyện có thật; chưa có hàng thì coi là tắt.
 * @returns true khi chủ kênh đã bật
 */
export async function isWriterSwitchedOn(): Promise<boolean> {
  const rows = await db().select({ value: appSettings.value }).from(appSettings)
    .where(eq(appSettings.key, TRUE_LIFE_SWITCH_KEY));

  return isTrueLifeWriterOn(rows.at(0)?.value);
}
