import { aiStatusSummary, buildLamps, isImageQuotaExhausted } from "@/lib/live/lamps";
import type { LiveStatus } from "@/lib/live/types";
import { AI_ROUTING_HREF, USAGE_HREF } from "@/lib/home/constants/home.constant";

/** Cảnh báo ngắn hiện trong ô máy ở menu trái. */
export interface MachineAlert {
  /** Câu cảnh báo. */
  text: string;
  /** Trang xử lý. */
  href: string;
}

/** Câu khi hết lượt vẽ ảnh. */
const IMAGE_EXHAUSTED_TEXT = "Ảnh AI hết lượt";

/**
 * Cảnh báo cần xử lý ngay: hết lượt vẽ ảnh, hoặc nguồn AI hết lượt.
 * @param status - trạng thái máy và hạn mức AI
 * @returns cảnh báo; null khi ổn
 */
export function machineAlertOf(status: LiveStatus): MachineAlert | null {
  const lamps = buildLamps(status);
  if (isImageQuotaExhausted(lamps)) {
    const text = status.queued > 0 ? `${IMAGE_EXHAUSTED_TEXT} · ${status.queued} video đang chờ` : IMAGE_EXHAUSTED_TEXT;

    return { text, href: USAGE_HREF };
  }

  const summary = aiStatusSummary(lamps);
  const needsAttention = summary.connected && !summary.ok;
  if (needsAttention) {
    return { text: summary.text, href: AI_ROUTING_HREF };
  }

  return null;
}
