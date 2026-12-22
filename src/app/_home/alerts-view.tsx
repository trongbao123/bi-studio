import { AlertTriangle, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Bone } from "@/components/skeletons";
import { AlertLevel } from "@/lib/home/enums/AlertLevel.enum";
import type { AlertSummary, HomeAlert } from "@/lib/home/home-alerts";
import { CardFrame, EmptyBody, ErrorBody } from "./card-states";
import { ALERT_SKELETON_ROWS, ALERTS_ARIA_LABEL, ALL_OK_HINT, ALL_OK_TEXT, CHECKING_LIMITS_TEXT, HEAD_ICON_SIZE } from "./constants/home-view.constant";
import { SectionStatus } from "./enums/SectionStatus.enum";
import { composeAlerts, loadFastAlertSignals, loadLimitFlags, type FastAlertSignals } from "./load-alerts";
import { settleSection } from "./section";

/** Dữ liệu thẻ cảnh báo. */
export interface AlertsViewProps {
  /** Các cảnh báo, tối đa 5. */
  alerts: HomeAlert[];
  /** Chip tóm tắt. */
  summary: AlertSummary;
  /** Còn đang đọc hạn mức chậm. */
  isChecking: boolean;
}

/**
 * Chip tóm tắt ở tiêu đề thẻ.
 * @param props - tóm tắt
 * @returns chip
 */
function SummaryChip({ summary }: { summary: AlertSummary }) {
  return <span className="ui-chip" data-tone={summary.level}><i aria-hidden="true" />{summary.text}</span>;
}

/**
 * Thẻ cảnh báo hệ thống: mỗi cảnh báo có tiêu đề, mô tả và liên kết xử lý; chip "N lỗi / N cần xem / Ổn".
 * @param props - cảnh báo, tóm tắt và cờ đang đọc hạn mức
 * @returns thẻ cảnh báo
 */
export function AlertsView({ alerts, summary, isChecking }: AlertsViewProps) {
  const icon = <AlertTriangle size={HEAD_ICON_SIZE} />;
  if (alerts.length === 0 && !isChecking) {
    return (
      <CardFrame label={ALERTS_ARIA_LABEL} title={ALERTS_ARIA_LABEL} icon={icon} action={<SummaryChip summary={summary} />}>
        <EmptyBody title={ALL_OK_TEXT} hint={ALL_OK_HINT} />
      </CardFrame>
    );
  }

  return (
    <CardFrame label={ALERTS_ARIA_LABEL} title={ALERTS_ARIA_LABEL} icon={icon} action={<SummaryChip summary={summary} />}>
      <ul className="ui-alerts">
        {alerts.map((alert) => (
          <li key={`alert-${alert.id}`} className="ui-alert" data-level={alert.level}>
            <span className="ui-ai" aria-hidden="true">{alert.level === AlertLevel.Ok ? <CheckCircle2 size={HEAD_ICON_SIZE} /> : <AlertTriangle size={HEAD_ICON_SIZE} />}</span>
            <div>
              <p className="ui-b">{alert.title}</p>
              <p className="ui-t4">{alert.body}</p>
              <Link href={alert.href} className="ui-fix">{alert.fixLabel} ›</Link>
            </div>
          </li>
        ))}
      </ul>
      {isChecking && <p className="ui-t4 ui-checking" role="status">{CHECKING_LIMITS_TEXT}</p>}
    </CardFrame>
  );
}

/**
 * Thẻ cảnh báo khi không đọc được tình trạng hệ thống.
 * @returns thẻ lỗi
 */
export function AlertsErrorView() {
  return (
    <CardFrame label={ALERTS_ARIA_LABEL} title={ALERTS_ARIA_LABEL} icon={<AlertTriangle size={HEAD_ICON_SIZE} />} role="alert">
      <ErrorBody title="Chưa đọc được tình trạng hệ thống" hint="Các khối khác vẫn dùng được." />
    </CardFrame>
  );
}

/**
 * Khung xương thẻ cảnh báo.
 * @returns khung xương
 */
export function AlertsSkeleton() {
  const rows = Array.from({ length: ALERT_SKELETON_ROWS }, (_, index) => index);

  return (
    <CardFrame label={ALERTS_ARIA_LABEL} title={ALERTS_ARIA_LABEL} icon={<AlertTriangle size={HEAD_ICON_SIZE} />} isBusy>
      <div className="ui-skrows">{rows.map((row) => <Bone key={`alert-skeleton-${row}`} className="h-11 w-full rounded-lg" />)}</div>
    </CardFrame>
  );
}

/**
 * Cảnh báo kèm hạn mức Kaggle/vidIQ; hạn mức đọc lỗi thì chỉ bỏ phần đó.
 * @param props - tín hiệu nhanh
 * @returns thẻ cảnh báo đầy đủ
 */
async function AlertsWithLimits({ signals }: { signals: FastAlertSignals }) {
  const limits = await loadLimitFlags().catch((error: unknown) => {
    console.error("home: không đọc được hạn mức Kaggle/vidIQ", error);

    return [];
  });
  const { alerts, summary } = composeAlerts(signals, limits);

  return <AlertsView alerts={alerts} summary={summary} isChecking={false} />;
}

/**
 * Cảnh báo hệ thống: tín hiệu nhanh hiện ngay, hạn mức chậm tải trong Suspense lồng nên không chặn lần vẽ đầu.
 * @returns thẻ cảnh báo
 */
export async function AlertsSection() {
  await connection();
  const section = await settleSection("cảnh báo", () => loadFastAlertSignals(new Date()));
  if (section.status === SectionStatus.Failed) {
    return <AlertsErrorView />;
  }

  const fast = composeAlerts(section.data, []);

  return (
    <Suspense fallback={<AlertsView alerts={fast.alerts} summary={fast.summary} isChecking />}>
      <AlertsWithLimits signals={section.data} />
    </Suspense>
  );
}
