import { cachedLimits } from "@/lib/cached";
import { notifyDelivered } from "@/lib/notify";
import { readQuotaAlertLastDay, readQuotaAlertPref, writeQuotaAlertLastDay } from "@/lib/quota-alert-store";
import { QUOTA_ALERT_TIME_ZONE } from "@/lib/studio/constants/quota-alert.constant";
import { quotaAlertToSend } from "@/lib/studio/quota-alert";
import { nearEmptyAlerts } from "@/lib/studio/quota-tone";

/** Ngôn ngữ cho ra định dạng yyyy-mm-dd. */
const DAY_FORMAT_LOCALE = "en-CA";

/** Thời gian tối đa cho cả lượt báo, để không kéo dài cron. */
const QUOTA_ALERT_TIMEOUT_MS = 15_000;

/**
 * Báo một lần mỗi ngày khi có nguồn hạn mức sắp cạn và chủ kênh đã bật công tắc. Lỗi hoặc quá hạn chỉ ghi log, không làm hỏng cron.
 * @param now - thời điểm chạy
 * @param timeoutMs - hạn chót của lượt báo
 */
export async function runQuotaAlert(now: Date, timeoutMs: number = QUOTA_ALERT_TIMEOUT_MS): Promise<void> {
  const deadline = new Promise<void>((resolve) => setTimeout(resolve, timeoutMs).unref());
  await Promise.race([alertOnce(now), deadline]);
}

/**
 * Một lượt đọc công tắc, hạn mức rồi gửi tin nếu cần.
 * @param now - thời điểm chạy
 */
async function alertOnce(now: Date): Promise<void> {
  try {
    const enabled = await readQuotaAlertPref();
    if (!enabled) {
      return;
    }

    const [rows, lastNotifiedDay] = await Promise.all([cachedLimits(), readQuotaAlertLastDay()]);
    const today = now.toLocaleDateString(DAY_FORMAT_LOCALE, { timeZone: QUOTA_ALERT_TIME_ZONE });
    const alerts = nearEmptyAlerts(rows);
    const message = quotaAlertToSend({ enabled, alerts, lastNotifiedDay, today });
    if (message === null) {
      return;
    }

    const delivered = await notifyDelivered(message);
    if (delivered) {
      await writeQuotaAlertLastDay(today);
    }
  } catch (error) {
    console.warn("thông báo hạn mức sắp cạn: bỏ qua do lỗi", error);
  }
}
