"use client";

import { useEffect, useRef } from "react";

type Point = { ratio: number; watch: number; relative: number };

const SECONDS_PER_MINUTE = 60;
const PERCENT_SCALE = 100;
const MINUTE_DECIMALS_SCALE = 10;
/** Mốc người xem hay rời đi: nửa phút đầu, 1 phút, rồi 5 và 10 phút — chỉ vẽ mốc nằm trong thời lượng video. */
const MILESTONE_MINUTES = [0.5, 1, 5, 10];
const WATCH_COLOR = "#59cbd8";
const RELATIVE_COLOR = "#59cbd855";
const MILESTONE_COLOR = "#aab1c066";
const AXIS_COLOR = "#aab1c0";
const minuteFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

/** Đổi tỉ lệ thời lượng của từng điểm đo ra phút (làm tròn 1 chữ số thập phân) để vẽ trục ngang theo phút. */
export function curveMinutes<T extends { ratio: number }>(curve: readonly T[], durationSec: number): number[] {
  return curve.map((point) => Math.round((point.ratio * durationSec / SECONDS_PER_MINUTE) * MINUTE_DECIMALS_SCALE) / MINUTE_DECIMALS_SCALE);
}

function milestonesWithin(durationSec: number): number[] {
  return MILESTONE_MINUTES.filter((minute) => minute * SECONDS_PER_MINUTE < durationSec);
}

/** % người xem còn lại tại điểm đo gần mốc phút nhất; trang này chỉ gọi với mốc đã nằm trong thời lượng. */
function watchPercentAtMinute(curve: Point[], minute: number, durationSec: number): number | null {
  if (!curve.length) return null;
  const target = minute * SECONDS_PER_MINUTE / durationSec;
  const nearest = curve.reduce((closest, point) => (Math.abs(point.ratio - target) < Math.abs(closest.ratio - target) ? point : closest));
  return Math.round(nearest.watch * PERCENT_SCALE);
}

/** Đường giữ chân theo phút (đường đặc: video này, đường mờ: video cùng loại), vạch đứt ở các mốc, kèm bảng số cho bàn phím/trình đọc màn hình. */
export function RetentionCurve({ curve, durationSec }: { curve: Point[]; durationSec: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const milestones = milestonesWithin(durationSec);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const markers = milestonesWithin(durationSec);
    let disposed = false;
    let destroy: (() => void) | undefined;
    const minutes = curveMinutes(curve, durationSec);
    const series = (pick: (point: Point) => number) => curve.map((point, index) => ({ x: minutes[index]!, y: Math.round(pick(point) * PERCENT_SCALE) }));
    import("chart.js/auto").then(({ Chart }) => {
      if (disposed) return;
      const chart = new Chart(element, {
        type: "line",
        data: {
          datasets: [
            { label: "Video này", data: series((point) => point.watch), borderColor: WATCH_COLOR, pointRadius: 0, borderWidth: 2 },
            { label: "Video cùng loại", data: series((point) => point.relative), borderColor: RELATIVE_COLOR, pointRadius: 0, borderWidth: 1.5 },
            ...markers.map((minute) => ({ label: `Mốc ${minuteFormat.format(minute)} phút`, data: [{ x: minute, y: 0 }, { x: minute, y: PERCENT_SCALE }], borderColor: MILESTONE_COLOR, borderDash: [4, 4], pointRadius: 0, borderWidth: 1 })),
          ],
        },
        options: { responsive: true, maintainAspectRatio: false, animation: false,
          interaction: { intersect: false, mode: "nearest", axis: "x" },
          plugins: { legend: { display: false } },
          scales: {
            x: { type: "linear", min: 0, max: durationSec / SECONDS_PER_MINUTE, title: { display: true, text: "Phút", color: AXIS_COLOR }, ticks: { color: AXIS_COLOR } },
            y: { min: 0, ticks: { callback: (value) => `${value}%`, color: AXIS_COLOR } },
          },
        },
      });
      destroy = () => chart.destroy();
    }).catch(() => {});
    return () => { disposed = true; destroy?.(); };
  }, [curve, durationSec]);
  return <figure className="space-y-3 py-3"><figcaption>Người xem còn lại theo phút · vạch đứt là mốc {milestones.map((minute) => minuteFormat.format(minute)).join(" / ")} phút</figcaption>
    <div className="relative h-52 sm:h-64"><canvas ref={canvas} role="img" aria-label="Biểu đồ phần trăm người xem còn lại theo phút, đường mờ là video cùng loại" /></div>
    <table className="w-full text-left"><caption className="sr-only">Phần trăm người xem còn lại tại từng mốc</caption>
      <thead><tr><th>Mốc</th><th>Còn lại</th></tr></thead>
      <tbody>{milestones.map((minute) => <tr key={minute}><td>{minuteFormat.format(minute)} phút</td><td>{watchPercentAtMinute(curve, minute, durationSec)}%</td></tr>)}</tbody></table>
  </figure>;
}
