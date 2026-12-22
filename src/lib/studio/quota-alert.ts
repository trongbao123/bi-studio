import { QUOTA_ALERT_HEADLINE } from "./constants/quota-alert.constant";
import type { QuotaAlert } from "./quota-tone";

/** Đầu vào quyết định gửi thông báo sắp cạn. */
export interface QuotaAlertDecisionInput {
  /** Công tắc của chủ kênh. */
  enabled: boolean;
  /** Các nguồn đang sắp cạn hoặc hết. */
  alerts: QuotaAlert[];
  /** Ngày đã báo gần nhất; null khi chưa báo lần nào. */
  lastNotifiedDay: string | null;
  /** Ngày hôm nay (giờ Việt Nam, yyyy-mm-dd). */
  today: string;
}

/**
 * Đọc giá trị lưu của công tắc; chỉ đúng `true` mới bật.
 * @param raw - giá trị lưu thô
 * @returns bật hay tắt
 */
export function parseQuotaAlertPref(raw: unknown): boolean {
  const isEnabled = raw === true;

  return isEnabled;
}

/**
 * Nội dung tin cần gửi hôm nay, hoặc null khi không nên gửi.
 * @param decision - công tắc, nguồn sắp cạn, ngày đã báo và hôm nay
 * @returns tin báo, null khi tắt / đã báo hôm nay / không nguồn nào
 */
export function quotaAlertToSend(decision: QuotaAlertDecisionInput): string | null {
  const { enabled, alerts, lastNotifiedDay, today } = decision;
  const hasNothingToReport = alerts.length === 0;
  const alreadyNotifiedToday = lastNotifiedDay === today;
  const isMuted = !enabled || alreadyNotifiedToday;
  if (isMuted || hasNothingToReport) {
    return null;
  }

  const lines = alerts.map((alert) => `${alert.name}: đã dùng ${alert.percent}%`);

  return [QUOTA_ALERT_HEADLINE, ...lines].join("\n");
}
