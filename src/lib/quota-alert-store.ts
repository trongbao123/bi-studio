import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { QUOTA_ALERT_LAST_DAY_KEY, QUOTA_ALERT_PREF_KEY } from "@/lib/studio/constants/quota-alert.constant";
import { parseQuotaAlertPref } from "@/lib/studio/quota-alert";

/**
 * Giá trị lưu của một khoá app_settings.
 * @param key - khoá
 * @returns giá trị thô, undefined khi chưa có dòng
 */
async function readSetting(key: string): Promise<unknown> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key));

  return row?.value;
}

/**
 * Ghi (thêm hoặc đè) một khoá app_settings.
 * @param key - khoá
 * @param value - giá trị
 */
async function writeSetting(key: string, value: boolean | string): Promise<void> {
  await db().insert(appSettings).values({ key, value }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

/**
 * Công tắc thông báo sắp cạn; thiếu dòng coi như tắt.
 * @returns bật hay tắt
 */
export async function readQuotaAlertPref(): Promise<boolean> {
  const raw = await readSetting(QUOTA_ALERT_PREF_KEY);

  return parseQuotaAlertPref(raw);
}

/**
 * Lưu công tắc thông báo sắp cạn.
 * @param enabled - bật hay tắt
 */
export async function writeQuotaAlertPref(enabled: boolean): Promise<void> {
  await writeSetting(QUOTA_ALERT_PREF_KEY, enabled);
}

/**
 * Ngày đã báo gần nhất.
 * @returns ngày yyyy-mm-dd, null khi chưa báo
 */
export async function readQuotaAlertLastDay(): Promise<string | null> {
  const raw = await readSetting(QUOTA_ALERT_LAST_DAY_KEY);

  return typeof raw === "string" ? raw : null;
}

/**
 * Ghi ngày đã báo.
 * @param day - ngày yyyy-mm-dd (giờ Việt Nam)
 */
export async function writeQuotaAlertLastDay(day: string): Promise<void> {
  await writeSetting(QUOTA_ALERT_LAST_DAY_KEY, day);
}

/**
 * Công tắc cho trang Cài đặt: lỗi DB thì ghi log rồi coi như tắt, không nuốt im lặng.
 * @returns bật hay tắt
 */
export async function readQuotaAlertPrefOrOff(): Promise<boolean> {
  try {
    return await readQuotaAlertPref();
  } catch (error) {
    console.warn("cài đặt: không đọc được công tắc hạn mức sắp cạn", error);

    return false;
  }
}
