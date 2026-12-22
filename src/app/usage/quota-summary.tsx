import { QuotaAlertList } from "@/components/studio/quota-alert-list";
import { untilText } from "@/lib/ai/sources";
import type { LimitRow } from "@/lib/limits";
import { resetClockText } from "@/lib/studio/reset-clock";
import { QUOTA_TONE_COLOR, QUOTA_TONE_LABEL } from "@/lib/studio/constants/quota-tone.constant";
import { SURFACE_CARD_CLASS, SURFACE_MUTED_TEXT_CLASS, SURFACE_TITLE_CLASS } from "@/lib/studio/constants/surface.constant";
import { QuotaTone } from "@/lib/studio/enums/QuotaTone.enum";
import { nearEmptyAlerts, quotaSummaryCards, type QuotaSummaryCard } from "@/lib/studio/quota-tone";

/** Thuộc tính khối tóm tắt hạn mức. */
interface QuotaSummaryProps {
  /** Hàng hạn mức đã đo. */
  rows: LimitRow[];
  /** Bây giờ, để tính còn bao lâu tới mốc đặt lại. */
  now: Date;
}

/** Thuộc tính một thẻ tóm tắt. */
interface SummaryCardViewProps {
  /** Thẻ cần vẽ. */
  card: QuotaSummaryCard;
  /** Bây giờ. */
  now: Date;
}

/**
 * Dòng mốc đặt lại thật của thẻ; rỗng khi nguồn không có mốc.
 * @param resetsAt - mốc đặt lại (ISO) hoặc null
 * @param now - bây giờ
 * @returns chữ hiển thị
 */
function resetLineOf(resetsAt: string | null, now: Date): string {
  if (resetsAt === null) {
    return "";
  }

  const resetDate = new Date(resetsAt);
  const clock = resetClockText(resetDate);
  if (resetDate.getTime() <= now.getTime()) {
    return `Đã đặt lại ${clock}`;
  }

  const remaining = untilText(resetDate, now);

  return `Đặt lại ${clock} · ${remaining}`;
}

/**
 * Một thẻ tóm tắt: tên nguồn, nhãn mức, số đã dùng trên tổng.
 * @param props - thẻ
 * @returns thẻ
 */
function SummaryCardView({ card, now }: SummaryCardViewProps) {
  const color = QUOTA_TONE_COLOR[card.tone];
  const percentText = card.percent === null ? "—" : `${card.percent}%`;
  const isCalm = card.tone === QuotaTone.Ok || card.tone === QuotaTone.Unknown;
  const borderColor = isCalm ? undefined : color;
  const hasAmount = card.percent !== null;
  const resetLine = resetLineOf(card.resetsAt, now);

  return (
    <li className={`${SURFACE_CARD_CLASS} space-y-2 p-5`} style={{ borderColor }}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className={`${SURFACE_TITLE_CLASS} truncate`}>{card.title}</h3>
        <span className="whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13.5px] font-semibold" style={{ color }}>{QUOTA_TONE_LABEL[card.tone]}</span>
      </div>
      <p className="text-[32px] font-bold leading-none tabular-nums">{percentText}</p>
      {hasAmount ? <p className={`${SURFACE_MUTED_TEXT_CLASS} truncate`} title={card.amountText}>{card.amountText}</p> : null}
      {resetLine ? <p className={SURFACE_MUTED_TEXT_CLASS}>{resetLine}</p> : null}
    </li>
  );
}

/**
 * Mục Cần để ý: các nguồn từ 90% trở lên, hoặc câu nói mọi nguồn còn đủ.
 * @param props - hàng hạn mức
 * @returns khối cần để ý
 */
function AttentionList({ rows }: { rows: LimitRow[] }) {
  const alerts = nearEmptyAlerts(rows);

  return (
    <section aria-label="Cần để ý" className={`${SURFACE_CARD_CLASS} p-5`}>
      <h2 className={SURFACE_TITLE_CLASS}>Cần để ý</h2>
      {alerts.length === 0 ? <p className={`${SURFACE_MUTED_TEXT_CLASS} mt-2`}>Mọi nguồn còn đủ hạn mức.</p> : null}
      <QuotaAlertList alerts={alerts} />
    </section>
  );
}

/**
 * Bốn thẻ GPU Kaggle, vidIQ, vẽ ảnh, Claude kèm mục Cần để ý; thiếu số hiện dấu gạch, không bịa.
 * @param props - hàng hạn mức
 * @returns khối tóm tắt
 */
export function QuotaSummary({ rows, now }: QuotaSummaryProps) {
  const cards = quotaSummaryCards(rows);

  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-4">
        {cards.map((card) => <SummaryCardView key={card.id} card={card} now={now} />)}
      </ul>
      <AttentionList rows={rows} />
    </div>
  );
}
