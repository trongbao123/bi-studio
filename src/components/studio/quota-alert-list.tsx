import { QUOTA_TONE_COLOR } from "@/lib/studio/constants/quota-tone.constant";
import type { QuotaAlert } from "@/lib/studio/quota-tone";

/**
 * Danh sách nguồn sắp cạn: tên và phần trăm đã dùng tô theo mức.
 * @param props - các cảnh báo
 * @returns danh sách
 */
export function QuotaAlertList({ alerts }: { alerts: QuotaAlert[] }) {
  return (
    <ul className="mt-2 space-y-1">
      {alerts.map((alert) => (
        <li key={alert.id} className="flex items-baseline justify-between gap-3 text-[15px]">
          <span className="font-semibold">{alert.name}</span>
          <span className="tabular-nums" style={{ color: QUOTA_TONE_COLOR[alert.tone] }}>đã dùng {alert.percent}%</span>
        </li>
      ))}
    </ul>
  );
}
