import type { DailyMetric } from "@/lib/studio/metric-series";

type MetricChartProps = { series: DailyMetric[]; unit: string };
const MAX_HEIGHT = 100;

/** The numeric labels and date captions expose the same series to assistive technology. */
export function MetricChart({ series, unit }: MetricChartProps) {
  const peak = Math.max(1, ...series.map(({ value }) => value ?? 0));
  return (
    <ol aria-label={`Số ${unit} theo ngày`} className="relative grid h-40 grid-cols-7 gap-1 rounded border border-border bg-surface-1 px-2 pt-2">
      {series.map(({ day, value }) => (
        <li key={day} className="relative flex min-w-0 flex-col items-center" title={`${day} · ${value === null ? "Chưa ghi nhận" : value + " " + unit}`}>
          <div className="relative flex w-full flex-1 items-end justify-center border-b border-border">
            {value !== null && <span aria-hidden className="w-1/2 max-w-10 rounded-t-sm bg-cyan-400/75" style={{ height: `${value / peak * MAX_HEIGHT}%` }} />}
          </div>
          <span className="mt-1 text-xs font-semibold tabular-nums">{value ?? <span aria-label="Chưa ghi nhận">—</span>}</span>
          <time dateTime={day} className="mb-1 text-[10px] tabular-nums text-muted">{day.slice(8)}/{day.slice(5, 7)}</time>
        </li>
      ))}
    </ol>
  );
}
