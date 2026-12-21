import Link from "next/link";
import { connection } from "next/server";
import { Bone } from "@/components/skeletons";
import { KPI_LABELS, MISSING_TEXT } from "@/lib/home/constants/home.constant";
import { KpiKey } from "@/lib/home/enums/KpiKey.enum";
import type { KpiCard } from "@/lib/home/kpi-model";
import { HOME_HREF, RELOAD_LABEL } from "./constants/home-view.constant";
import { loadHomeScope } from "@/lib/home/read/home-reads";
import { loadHomeKpis } from "./load-channels";
import { SectionStatus } from "./enums/SectionStatus.enum";
import { settleSection } from "./section";

/** Dữ liệu hàng KPI. */
export interface KpiRowViewProps {
  /** Bốn thẻ. */
  cards: KpiCard[];
  /** Phạm vi đang xem, vd "Cả hai kênh". */
  scopeLabel: string;
}

/** Thứ tự bốn thẻ khi chưa có số. */
const KPI_ORDER: readonly KpiKey[] = [KpiKey.Views, KpiKey.Ctr, KpiKey.Retention, KpiKey.Published];

/**
 * Hàng bốn thẻ KPI: nhãn, số lớn tô theo ngưỡng, độ chênh kèm chữ so sánh.
 * @param props - bốn thẻ và phạm vi
 * @returns hàng KPI
 */
export function KpiRowView({ cards, scopeLabel }: KpiRowViewProps) {
  return (
    <section className="ui-kpis" aria-label={`Số liệu 28 ngày, ${scopeLabel}`}>
      {cards.map((card) => (
        <div key={`kpi-${card.key}`} className="ui-kpi">
          <span className="ui-kpi-label">{card.label}</span>
          <span className="ui-kpi-value" data-tone={card.tone}>{card.valueText}</span>
          {card.delta && (
            <div className="ui-drow">
              <span className="ui-delta" data-dir={card.delta.direction}>{card.delta.text}</span>
              <span className="ui-cmp">{card.compareText}</span>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

/**
 * Hàng KPI khi chưa có số liệu nào: bốn ô gạch ngang.
 * @returns hàng KPI rỗng
 */
export function KpiEmptyView() {
  return (
    <section className="ui-kpis" aria-label="Số liệu 28 ngày">
      {KPI_ORDER.map((key) => (
        <div key={`kpi-${key}`} className="ui-kpi">
          <span className="ui-kpi-label">{KPI_LABELS[key]}</span>
          <span className="ui-kpi-value" data-tone="neutral">{MISSING_TEXT}</span>
        </div>
      ))}
    </section>
  );
}

/**
 * Hàng KPI khi không đọc được số liệu.
 * @returns thẻ lỗi
 */
export function KpiErrorView() {
  return (
    <section className="ui-kpis ui-kpis-error" role="alert" aria-label="Số liệu 28 ngày">
      <div className="ui-kpi ui-kpi-wide">
        <span className="ui-chip" data-tone="bad">Số liệu chưa tải được</span>
        <span className="ui-t4">Các khối khác vẫn dùng được; thử tải lại.</span>
        <Link href={HOME_HREF} prefetch={false} className="ui-ghost">{RELOAD_LABEL}</Link>
      </div>
    </section>
  );
}

/**
 * Khung xương hàng KPI khi đang tải.
 * @returns khung xương
 */
export function KpiSkeleton() {
  return (
    <section className="ui-kpis" aria-busy="true" aria-label="Số liệu 28 ngày">
      {KPI_ORDER.map((key) => (
        <div key={`kpi-${key}`} className="ui-kpi"><Bone className="h-3 w-24 rounded-md" /><Bone className="h-8 w-32 rounded-md" /></div>
      ))}
    </section>
  );
}

/**
 * Hàng KPI của phạm vi đang xem; lỗi đọc chỉ làm thẻ này hiện trạng thái lỗi.
 * @returns hàng KPI
 */
export async function KpiSection() {
  await connection();
  const section = await settleSection("KPI", () => loadHomeKpis(new Date()));
  if (section.status === SectionStatus.Failed) {
    return <KpiErrorView />;
  }

  const scope = await loadHomeScope();
  const scopeLabel = scope.options.find((option) => option.key === scope.channel)?.name ?? "Cả hai kênh";
  const hasAnyValue = section.data.some((card) => card.valueText !== MISSING_TEXT && card.key !== KpiKey.Published);
  if (!hasAnyValue) {
    return <KpiEmptyView />;
  }

  return <KpiRowView cards={section.data} scopeLabel={scopeLabel} />;
}
