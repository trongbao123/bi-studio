"use client";

import { useEffect, useRef, useState } from "react";

const DAYS_PER_PAGE = 7;

type DailyView = { day: string; views: number };

/** Chart.js hiển thị cùng các số đo ngày với bảng truy cập bằng bàn phím. */
export function DailyViews({ rows }: { rows: DailyView[] }) {
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(rows.length / DAYS_PER_PAGE));
  const currentPage = Math.min(page, pageCount - 1);
  const end = rows.length - currentPage * DAYS_PER_PAGE;
  const visibleDays = rows.slice(Math.max(0, end - DAYS_PER_PAGE), end).reverse();
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let disposed = false;
    let destroy: (() => void) | undefined;
    import("chart.js/auto").then(({ Chart }) => {
      if (disposed) return;
      const chart = new Chart(element, {
        type: "line",
        data: {
          labels: rows.map(row => row.day),
          datasets: [{ label: "Lượt xem", data: rows.map(row => row.views), borderColor: "#59cbd8", backgroundColor: "#59cbd81a", fill: true, pointRadius: rows.length > 28 ? 0 : 3 }],
        },
        options: { responsive: true, maintainAspectRatio: false, animation: false,
          interaction: { intersect: false, mode: "index" },
          plugins: { legend: { display: false } },
          scales: { y: { beginAtZero: true, ticks: { precision: 0, color: "#aab1c0" } }, x: { ticks: { maxTicksLimit: 7, color: "#aab1c0" } } },
        },
      });
      destroy = () => chart.destroy();
    }).catch(() => {});
    return () => { disposed = true; destroy?.(); };
  }, [rows]);
  return <figure className="space-y-3 py-3"><figcaption>Lượt xem theo ngày</figcaption>
    <div className="relative h-52"><canvas ref={canvas} role="img" aria-label="Biểu đồ lượt xem theo ngày" /></div>
    <details><summary className="cursor-pointer text-muted">Bảng số liệu ngày</summary>
      <table className="w-full text-left"><thead><tr><th>Ngày</th><th>Lượt xem</th></tr></thead>
        <tbody>{visibleDays.map(row => <tr key={row.day}><td>{row.day}</td><td>{row.views}</td></tr>)}</tbody></table>
      {pageCount > 1 && <nav aria-label="Trang số liệu ngày" className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2">
        <button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} className="rounded px-3 py-2 hover:bg-surface-3 disabled:opacity-40">← Mới hơn</button>
        <span aria-live="polite">{currentPage + 1} / {pageCount}</span>
        <button type="button" disabled={currentPage === pageCount - 1} onClick={() => setPage(currentPage + 1)} className="rounded px-3 py-2 hover:bg-surface-3 disabled:opacity-40">Cũ hơn →</button>
      </nav>}
    </details></figure>;
}

/** Tra một mốc trên đường giữ chân bằng cảm ứng hoặc bàn phím. */
export function RetentionCursor({ labels }: { labels: string[] }) {
  const [index, setIndex] = useState(0);
  const current = Math.min(index, labels.length - 1);
  return <label className="flex flex-wrap items-center gap-3 text-sm">
    <span>Tra mốc</span><input className="min-w-28 flex-1" type="range" min={0} max={labels.length - 1} value={current}
      aria-valuetext={labels[current]} onChange={event => setIndex(event.currentTarget.valueAsNumber)} />
    <output>{labels[current]}</output>
  </label>;
}
