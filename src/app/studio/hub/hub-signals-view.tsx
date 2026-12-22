import Link from "next/link";
import type { LimitRow } from "@/lib/limits";
import { QUOTA_TONE_COLOR } from "@/lib/studio/constants/quota-tone.constant";
import { SURFACE_CARD_CLASS, SURFACE_MUTED_TEXT_CLASS, SURFACE_TITLE_CLASS } from "@/lib/studio/constants/surface.constant";
import { gpuHoursLeftText, nearEmptyAlerts } from "@/lib/studio/quota-tone";

/** Trang Hạn mức, đích của các tín hiệu. */
const USAGE_HREF = "/usage";

/** Chữ khi chưa đọc được hạn mức. */
const NO_LIMITS_TEXT = "Chưa đọc được hạn mức";

/** Thuộc tính khối tín hiệu. */
interface HubSignalsViewProps {
  /** Hàng hạn mức đã đo; null khi đọc lỗi. */
  rows: LimitRow[] | null;
}

/**
 * Một ô số: số lớn và nhãn.
 * @param props - số và nhãn
 * @returns ô số
 */
function SignalTile({ value, label }: { value: string; label: string }) {
  return (
    <div className={`${SURFACE_CARD_CLASS} flex items-center gap-4 px-5 py-4`}>
      <span className="text-[32px] font-bold leading-none tabular-nums">{value}</span>
      <span className={SURFACE_MUTED_TEXT_CLASS}>{label}</span>
    </div>
  );
}

/**
 * Hai ô số trên đầu trang Hệ thống và mục Cần để ý, đều từ hạn mức đã đo; không đọc được thì dấu gạch.
 * @param props - hàng hạn mức hoặc null
 * @returns khối tín hiệu
 */
export function HubSignalsView({ rows }: HubSignalsViewProps) {
  if (rows === null) {
    return (
      <section aria-label="Tín hiệu hạn mức" className="grid gap-4 sm:grid-cols-2">
        <SignalTile value="—" label="GPU còn lại" />
        <SignalTile value="—" label="nguồn sắp cạn" />
        <p className={`${SURFACE_MUTED_TEXT_CLASS} sm:col-span-2`}>{NO_LIMITS_TEXT}.</p>
      </section>
    );
  }

  const alerts = nearEmptyAlerts(rows);

  return (
    <section aria-label="Tín hiệu hạn mức" className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <SignalTile value={gpuHoursLeftText(rows)} label="GPU còn lại tuần này" />
        <SignalTile value={String(alerts.length)} label="nguồn sắp cạn" />
      </div>
      <div className={`${SURFACE_CARD_CLASS} space-y-2 p-5`}>
        <h2 className={SURFACE_TITLE_CLASS}>Cần để ý</h2>
        {alerts.length === 0 ? <p className={SURFACE_MUTED_TEXT_CLASS}>Mọi thứ ổn: các nguồn còn đủ hạn mức.</p> : null}
        <ul className="space-y-1">
          {alerts.map((alert) => (
            <li key={alert.id} className="flex items-baseline justify-between gap-3 text-[15px]">
              <span className="font-semibold">{alert.name}</span>
              <span className="tabular-nums" style={{ color: QUOTA_TONE_COLOR[alert.tone] }}>đã dùng {alert.percent}%</span>
            </li>
          ))}
        </ul>
        <Link href={USAGE_HREF} prefetch={false} className="inline-flex min-h-10 items-center text-[13.5px] font-semibold text-[var(--accent-text,#b4a2ff)] hover:underline">Mở Hạn mức và chi phí</Link>
      </div>
    </section>
  );
}
