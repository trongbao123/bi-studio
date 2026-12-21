import { StoryTab } from "./enums/StoryTab.enum";
import type { StoriesKpi } from "./stories-kpi";

/** Thuộc tính hàng KPI. */
interface StoriesKpiRowProps {
  /** Số liệu truy vấn. */
  kpi: StoriesKpi;
  /** Số chương theo tab. */
  counts: Record<StoryTab, number>;
}

/** Thẻ một chỉ số. */
interface KpiCardProps {
  /** Nhãn. */
  label: string;
  /** Giá trị lớn. */
  value: string;
  /** Dòng phụ. */
  hint: string;
}

/**
 * Một thẻ KPI.
 * @param props - nhãn, giá trị, ghi chú
 * @returns thẻ
 */
function KpiCard(props: KpiCardProps) {
  return (
    <div className="rounded-[var(--r-card,16px)] border border-[var(--line,#232835)] bg-[var(--panel,#12151c)] p-5">
      <p className="text-[13.5px] text-muted">{props.label}</p>
      <p className="mt-1 text-[30px] leading-tight font-bold tabular-nums">{props.value}</p>
      <p className="mt-1 text-[13.5px] text-muted">{props.hint}</p>
    </div>
  );
}

/**
 * Bốn thẻ KPI: cần bạn, chương mới 7 ngày, điểm Doctor trung bình, đã đăng.
 * @param props - số liệu và số chương theo tab
 * @returns hàng KPI
 */
export function StoriesKpiRow(props: StoriesKpiRowProps) {
  const { kpi, counts } = props;
  const doctor = kpi.averageDoctor === null ? "—" : String(kpi.averageDoctor);
  const weekDelta = kpi.newThisWeek - kpi.newLastWeek;
  const weekHint = `${weekDelta >= 0 ? "+" : ""}${weekDelta} so với 7 ngày trước`;

  return (
    <section aria-label="Số liệu chính" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard label="Cần bạn làm" value={`${counts[StoryTab.Mine]} chương`} hint={`${counts[StoryTab.Machine]} chương máy đang làm`} />
      <KpiCard label="Chương mới 7 ngày" value={`${kpi.newThisWeek} chương`} hint={weekHint} />
      <KpiCard label="Điểm Doctor trung bình" value={doctor} hint="trên các chương đã chấm" />
      <KpiCard label="Chương đã đăng" value={`${counts[StoryTab.Done]}/${counts[StoryTab.All]}`} hint="đã đăng / tổng số chương" />
    </section>
  );
}
