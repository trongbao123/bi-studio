"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useLive } from "@/lib/live/store";
import type { YtStat } from "@/lib/live/types";

type Publication = { id: string; episodeId: number; project: string; title: string; format: string; publishAt: string | null; initial: YtStat | null };
type SortKey = "views" | "publishAt" | "syncedAt";
type Row = Publication & { sample: YtStat | null };

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "views", label: "Lượt xem" },
  { key: "publishAt", label: "Ngày đăng" },
  { key: "syncedAt", label: "Đồng bộ" },
];

function sortValue(row: Row, key: SortKey): number {
  if (key === "views") return row.sample?.views ?? -1;
  if (key === "publishAt") return row.publishAt ? Date.parse(row.publishAt) : -1;
  return row.sample?.at ?? -1;
}

/** Bảng video sắp xếp được theo view, ngày đăng hay lần đồng bộ gần nhất — kiểu bảng YouTube Studio Analytics. */
export function PublicationAnalytics({ publications }: { publications: Publication[] }) {
  const { stats } = useLive();
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "views", desc: true });
  const rows = useMemo<Row[]>(() => {
    const withSample = publications.map((publication) => {
      const live = stats?.videos[publication.id];
      const sample = live && live.at >= (publication.initial?.at ?? 0) ? live : publication.initial;
      return { ...publication, sample };
    });
    const sorted = [...withSample].sort((a, b) => sortValue(b, sort.key) - sortValue(a, sort.key));
    return sort.desc ? sorted : sorted.reverse();
  }, [publications, stats, sort]);
  const peak = Math.max(1, ...rows.map((row) => row.sample?.views ?? 0));
  const toggleSort = (key: SortKey) => setSort((prev) => ({ key, desc: prev.key === key ? !prev.desc : true }));
  return <div className="card !p-0 overflow-hidden overflow-x-auto">
    <table className="w-full text-left text-sm">
      <thead className="bg-white/[.04] text-xs font-semibold uppercase tracking-wide text-muted">
        <tr>
          <th scope="col" className="px-4 py-2.5">Dự án / tập</th>
          <th scope="col" className="px-4 py-2.5">Định dạng</th>
          {COLUMNS.map(({ key, label }) => (
            <th key={key} scope="col" className="px-4 py-2.5">
              <button type="button" onClick={() => toggleSort(key)} className="flex items-center gap-1 whitespace-nowrap hover:text-foreground">
                {label} {sort.key === key && (sort.desc ? <ArrowDown size={12} aria-hidden="true" /> : <ArrowUp size={12} aria-hidden="true" />)}
              </button>
            </th>
          ))}
          <th scope="col" className="px-4 py-2.5"><span className="sr-only">Báo cáo</span></th>
        </tr>
      </thead>
      <tbody>{rows.map(row => <tr key={row.episodeId + ":" + row.id} className="border-t border-border hover:bg-white/[.03]">
        <td className="px-4 py-3"><small className="block text-muted">{row.project}</small><Link prefetch={false} href={`/studio/analytics?video=${encodeURIComponent(row.id)}`} className="font-medium hover:underline">{row.title}</Link></td>
        <td className="px-4 py-3 text-muted">{row.format}</td>
        <td className="min-w-32 px-4 py-3 tabular-nums">{row.sample ? <>
          <span className="text-base font-bold text-foreground">{row.sample.views.toLocaleString("vi-VN")}</span>
          <div aria-hidden="true" className="mt-1.5 h-1 rounded bg-surface-3"><div className="h-full rounded bg-accent-2 shadow-[0_0_8px_var(--accent-2)]" style={{ width: `${row.sample.views / peak * 100}%` }} /></div>
        </> : <span className="text-muted">Chưa đo</span>}</td>
        <td className="px-4 py-3 text-xs text-muted">{row.publishAt ? <time dateTime={row.publishAt}>{new Date(row.publishAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time> : "—"}</td>
        <td className="px-4 py-3 text-xs text-muted">{row.sample ? <time dateTime={new Date(row.sample.at).toISOString()}>{new Date(row.sample.at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time> : "—"}</td>
        <td className="px-4 py-3"><Link href={`/studio/analytics?video=${encodeURIComponent(row.id)}`} prefetch={false} className="text-accent-2 hover:underline">Phân tích</Link></td>
      </tr>)}</tbody>
    </table>
  </div>;
}
