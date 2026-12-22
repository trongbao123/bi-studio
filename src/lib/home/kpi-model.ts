import type { ChannelHealth } from "@/lib/channel-health";
import { COMPARE_MONTH_TEXT, COMPARE_WEEK_TEXT, KPI_LABELS } from "./constants/home.constant";
import { DeltaUnit } from "./enums/DeltaUnit.enum";
import { KpiKey } from "./enums/KpiKey.enum";
import { KpiMetric } from "./enums/KpiMetric.enum";
import { KpiTone } from "./enums/KpiTone.enum";
import { formatInt, formatPercentInt, formatPercentOneDecimal } from "./format";
import type { HealthMeasure } from "./health-history";
import { countChange, kpiDelta, kpiTone, pointChange, type KpiDelta } from "./kpi";

/** Một thẻ KPI đã tính xong để hiện. */
export interface KpiCard {
  /** Khoá thẻ. */
  key: KpiKey;
  /** Nhãn trên thẻ. */
  label: string;
  /** Số lớn đã định dạng. */
  valueText: string;
  /** Màu theo ngưỡng. */
  tone: KpiTone;
  /** Độ chênh; null khi thiếu mốc so. */
  delta: KpiDelta | null;
  /** Chữ "so với …" kèm độ chênh; null khi không có độ chênh. */
  compareText: string | null;
}

/** Đầu vào dựng bốn thẻ KPI. */
export interface KpiModelInput {
  /** Số đo CTR và giữ chân của phạm vi đang xem. */
  health: ChannelHealth;
  /** Số đo khoảng 7 ngày trước; null khi chưa có lịch sử. */
  previous: HealthMeasure | null;
  /** Lượt xem 28 ngày và chênh theo tuần. */
  views: { total: number | null; weekPercent: number | null };
  /** Số video dài đã đăng trong 28 ngày này và 28 ngày trước. */
  published: { current: number; previous: number | null };
}

/**
 * Thẻ có độ chênh kèm chữ so sánh.
 * @param base - thẻ chưa có chênh
 * @param change - độ chênh thô; null khi thiếu
 * @param unit - đơn vị
 * @param compareText - chữ "so với …"
 * @returns thẻ hoàn chỉnh
 */
function withDelta(base: Omit<KpiCard, "delta" | "compareText">, change: number | null, unit: DeltaUnit, compareText: string): KpiCard {
  const delta = kpiDelta(change, unit);

  const shownCompareText = delta ? compareText : null;

  return { ...base, delta, compareText: shownCompareText };
}

/**
 * Bốn thẻ KPI: lượt xem 28 ngày, CTR, giữ chân phút 2, số video đã đăng.
 * @param model - số đo, mốc so sánh, lượt xem và số video
 * @returns bốn thẻ theo thứ tự cố định
 */
export function buildKpiCards(model: KpiModelInput): KpiCard[] {
  const { health, previous, views, published } = model;
  const viewsBase = { key: KpiKey.Views, label: KPI_LABELS[KpiKey.Views], valueText: formatInt(views.total), tone: KpiTone.Neutral };
  const ctrBase = { key: KpiKey.Ctr, label: KPI_LABELS[KpiKey.Ctr], valueText: formatPercentOneDecimal(health.ctr), tone: kpiTone(KpiMetric.Ctr, health.ctr) };
  const retentionBase = {
    key: KpiKey.Retention, label: KPI_LABELS[KpiKey.Retention], valueText: formatPercentInt(health.min2), tone: kpiTone(KpiMetric.Retention, health.min2),
  };
  const publishedBase = { key: KpiKey.Published, label: KPI_LABELS[KpiKey.Published], valueText: formatInt(published.current), tone: KpiTone.Neutral };
  const ctrChange = pointChange(health.ctr, previous?.ctr ?? null);
  const retentionChange = pointChange(health.min2, previous?.min2 ?? null);
  const publishedChange = countChange(published.current, published.previous);

  return [
    withDelta(viewsBase, views.weekPercent, DeltaUnit.Percent, COMPARE_WEEK_TEXT),
    withDelta(ctrBase, ctrChange, DeltaUnit.Points, COMPARE_WEEK_TEXT),
    withDelta(retentionBase, retentionChange, DeltaUnit.Points, COMPARE_WEEK_TEXT),
    withDelta(publishedBase, publishedChange, DeltaUnit.Count, COMPARE_MONTH_TEXT),
  ];
}
