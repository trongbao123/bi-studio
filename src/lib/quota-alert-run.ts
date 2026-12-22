import { cachedLimits } from "@/lib/cached";
import { notify } from "@/lib/notify";
import { readQuotaAlertLastDay, readQuotaAlertPref, writeQuotaAlertLastDay } from "@/lib/quota-alert-store";
import { QUOTA_ALERT_TIME_ZONE } from "@/lib/studio/constants/quota-alert.constant";
import { quotaAlertToSend } from "@/lib/studio/quota-alert";
import { nearEmptyAlerts } from "@/lib/studio/quota-tone";

/** Ngôn ngữ cho ra định dạng yyyy-mm-dd. */
const DAY_FORMAT_LOCALE = "en-CA";

/**
 * Báo một lần mỗi ngày khi có nguồn hạn mức sắp cạn và chủ kênh đã bật công tắc. Lỗi chỉ ghi log, không làm hỏng cron.
 * @param now - thời điểm chạy
 */
export async function runQuotaAlert(now: Date): Promise<void> {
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

    const delivered = await notify(message);
    if (delivered) {
      await writeQuotaAlertLastDay(today);
    }
  } catch (error) {
    console.warn("thông báo hạn mức sắp cạn: bỏ qua do lỗi", error);
  }
}
