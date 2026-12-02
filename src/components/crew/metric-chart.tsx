"use client";

import { useEffect, useRef } from "react";
import type { DailyMetric } from "@/lib/studio/metric-series";

type MetricChartProps = { series: DailyMetric[]; unit: string };

export function MetricChart({ series, unit }: MetricChartProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let disposed = false;
    let destroy: (() => void) | undefined;
    import("chart.js").then(({ Chart, BarController, BarElement, CategoryScale, LinearScale, Tooltip }) => {
      if (disposed) return;
      Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);
      const chart = new Chart(element, {
        type: "bar",
        data: {
          labels: series.map(({ day }) => day.slice(8) + "/" + day.slice(5, 7)),
          datasets: [{ label: unit, data: series.map(({ value }) => value), backgroundColor: "#53cbd6", hoverBackgroundColor: "#9ceaf0", maxBarThickness: 38, borderRadius: 3 }],
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation: false,
          scales: {
            x: { grid: { display: false }, ticks: { color: "#b9c0ce" } },
            y: { beginAtZero: true, suggestedMax: 1, ticks: { color: "#a7b1c2", precision: 0, maxTicksLimit: 5 }, grid: { color: "#2b303b" } },
          },
        },
      });
      destroy = () => chart.destroy();
    }).catch(() => { /* Recorded values remain available below the canvas. */ });
    return () => { disposed = true; destroy?.(); };
  }, [series, unit]);

  return <figure className="rounded-md border border-border bg-surface-1 p-3">
    <div className="relative h-44"><canvas ref={canvas} role="img" aria-label={`Biểu đồ ${unit} theo ngày UTC`} /></div>
    <ol aria-label={`Số ${unit} theo ngày`} className="mt-2 grid grid-cols-7 border-t border-border pt-2 text-center">
      {series.map(({ day, value }) => <li key={day} className="min-w-0">
        <time dateTime={day} className="block text-[11px] text-muted">{day.slice(8)}/{day.slice(5, 7)}</time>
        <span className="text-xs font-semibold tabular-nums">{value ?? <span aria-label="Chưa ghi nhận">—</span>}</span>
      </li>)}
    </ol>
  </figure>;
}
