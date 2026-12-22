import type { LimitRow } from "@/lib/limits";
import { QUOTA_TONE_COLOR, QUOTA_TONE_LABEL } from "@/lib/studio/constants/quota-tone.constant";
import { SURFACE_CARD_CLASS, SURFACE_MUTED_TEXT_CLASS, SURFACE_TITLE_CLASS } from "@/lib/studio/constants/surface.constant";
import { QuotaTone } from "@/lib/studio/enums/QuotaTone.enum";
import { nearEmptyAlerts, quotaSummaryCards, type QuotaSummaryCard } from "@/lib/studio/quota-tone";

/** Thuộc tính khối tóm tắt hạn mức. */
interface QuotaSummaryProps {
  /** Hàng hạn mức đã đo. */
  rows: LimitRow[];
}

/**
 * Một thẻ tóm tắt: tên nguồn, nhãn mức, số đã dùng trên tổng.
 * @param props - thẻ
 * @returns thẻ
 */
function SummaryCardView({ card }: { card: QuotaSummaryCard }) {
  const color = QUOTA_TONE_COLOR[card.tone];
  const percentText = card.percent === null ? "—" : `${card.percent}%`;
  const isCalm = card.tone === QuotaTone.Ok || card.tone === QuotaTone.Unknown;
  const borderColor = isCalm ? undefined : color;

  return (
    <li className={`${SURFACE_CARD_CLASS} space-y-2 p-5`} style={{ borderColor }}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className={`${SURFACE_TITLE_CLASS} truncate`}>{card.title}</h3>
        <span className="whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13.5px] font-semibold" style={{ color }}>{QUOTA_TONE_LABEL[card.tone]}</span>
      </div>
      <p className="text-[32px] font-bold leading-none tabular-nums">{percentText}</p>
      <p className={`${SURFACE_MUTED_TEXT_CLASS} truncate`} title={card.amountText}>{card.amountText}</p>
    </li>
  );
}

/**
 * Mục Cần để ý: các nguồn từ 90% trở lên, hoặc câu nói mọi nguồn còn đủ.
 * @param props - hàng hạn mức
 * @returns khối cần để ý
 */
function AttentionList({ rows }: QuotaSummaryProps) {
  const alerts = nearEmptyAlerts(rows);

  return (
    <section aria-label="Cần để ý" className={`${SURFACE_CARD_CLASS} p-5`}>
      <h2 className={SURFACE_TITLE_CLASS}>Cần để ý</h2>
      {alerts.length === 0 ? <p className={`${SURFACE_MUTED_TEXT_CLASS} mt-2`}>Mọi nguồn còn đủ hạn mức.</p> : null}
      <ul className="mt-2 space-y-1">
        {alerts.map((alert) => (
          <li key={alert.id} className="flex items-baseline justify-between gap-3 text-[15px]">
            <span className="font-semibold">{alert.name}</span>
            <span className="tabular-nums" style={{ color: QUOTA_TONE_COLOR[alert.tone] }}>đã dùng {alert.percent}%</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Bốn thẻ GPU Kaggle, vidIQ, vẽ ảnh, Claude kèm mục Cần để ý; thiếu số hiện dấu gạch, không bịa.
 * @param props - hàng hạn mức
 * @returns khối tóm tắt
 */
export function QuotaSummary({ rows }: QuotaSummaryProps) {
  const cards = quotaSummaryCards(rows);

  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 min-[1500px]:grid-cols-4">
        {cards.map((card) => <SummaryCardView key={card.id} card={card} />)}
      </ul>
      <AttentionList rows={rows} />
    </div>
  );
}
