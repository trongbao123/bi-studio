"use client";

import { lazy, Suspense, useState } from "react";
import type { DailyMetric } from "@/lib/studio/metric-series";
import { MetricChart } from "./metric-chart";

const SpatialUsage = lazy(() => import("./gpu-usage-three"));
type UsageViewProps = { series: DailyMetric[] };

/** Open the optional spatial view on demand while preserving the recorded date/value pairs. */
export function GpuUsageView({ series }: UsageViewProps) {
  const [spatial, setSpatial] = useState(false);
  const observed = series.some(({ value }) => value !== null);
  return <section className="space-y-3 rounded-xl border border-white/10 bg-black/25 p-4">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-sm font-semibold">Thời gian GPU ước tính theo ngày</h2>
        <p className="text-xs text-muted">Phút GPU ước tính gồm khởi động · 7 ngày UTC</p></div>
      {observed && <button type="button" aria-pressed={spatial} onClick={() => setSpatial(!spatial)} className="btn-secondary !px-3 !py-1.5 text-xs">Biểu đồ 3D</button>}
    </header>
    {spatial && <Suspense fallback={<p role="status" className="text-xs text-muted">Đang mở biểu đồ 3D…</p>}><SpatialUsage series={series} /></Suspense>}
    <MetricChart series={series} unit="phút" />
  </section>;
}
