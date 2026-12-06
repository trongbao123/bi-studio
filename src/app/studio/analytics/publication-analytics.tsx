"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useLive } from "@/lib/live/store";
import type { YtStat } from "@/lib/live/types";

type Insight = { ctr: number | null; avgViewPct: number | null; sec30: number | null; sec60: number | null };
type Publication = { id: string; episodeId: number; project: string; title: string; format: string; publishAt: string | null; initial: YtStat | null; insight: Insight };
type SortKey = "views" | "ctr" | "avgViewPct" | "sec30" | "sec60" | "publishAt" | "syncedAt";
type Row = Publication & { sample: YtStat | null };

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "views", label: "Lượt xem" },
  { key: "ctr", label: "CTR" },
  { key: "avgViewPct", label: "% xem TB" },
  { key: "sec30", label: "Giữ chân 30s" },
  { key: "sec60", label: "Giữ chân 1p" },
  { key: "publishAt", label: "Ngày đăng" },
  { key: "syncedAt", label: "Đồng bộ" },
];

/** `null`/`undefined` luôn xếp CUỐI bất kể tăng hay giảm — "chưa đo" không nên trộn vào giữa dãy số thật. */
function sortValue(row: Row, key: SortKey): number {
  if (key === "views") return row.sample?.views ?? -1;
  if (key === "ctr") return row.insight.ctr ?? -1;
  if (key === "avgViewPct") return row.insight.avgViewPct ?? -1;
  if (key === "sec30") return row.insight.sec30 ?? -1;
  if (key === "sec60") return row.insight.sec60 ?? -1;
  if (key === "publishAt") return row.publishAt ? Date.parse(row.publishAt) : -1;
  return row.sample?.at ?? -1;
}

const percentCell = (value: number | null) => value == null ? <span className="text-muted">—</span> : <span className="tabular font-semibold">{value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%</span>;

/** Bảng video sắp xếp được theo view/CTR/%xem/giữ chân/ngày đăng/đồng bộ — kiểu bảng YouTube Studio Analytics. Chưa có số đo → "—", đẩy xuống cuối khi sắp xếp. */
export function PublicationAnalytics({ publications }: { publications: Publication[] }) {
  const { stats } = useLive();
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "views", desc: true });
  const rows = useMemo<Row[]>(() => {
    const withSample = publications.map((publication) => {
      const live = stats?.videos[publication.id];
      const sample = live && live.at >= (publication.initial?.at ?? 0) ? live : publication.initial;
      return { ...publication, sample };
    });
    const missingLast = (row: Row) => (sortValue(row, sort.key) === -1 ? 1 : 0);
    const sorted = [...withSample].sort((a, b) => missingLast(a) - missingLast(b) || sortValue(b, sort.key) - sortValue(a, sort.key));
    return sort.desc ? sorted : [...sorted.filter((row) => !missingLast(row)).reverse(), ...sorted.filter(missingLast)];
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
        <td className="px-4 py-3 tabular-nums">{percentCell(row.insight.ctr)}</td>
        <td className="px-4 py-3 tabular-nums">{percentCell(row.insight.avgViewPct)}</td>
        <td className="px-4 py-3 tabular-nums">{percentCell(row.insight.sec30)}</td>
        <td className="px-4 py-3 tabular-nums">{percentCell(row.insight.sec60)}</td>
        <td className="px-4 py-3 text-xs text-muted">{row.publishAt ? <time dateTime={row.publishAt}>{new Date(row.publishAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time> : "—"}</td>
        <td className="px-4 py-3 text-xs text-muted">{row.sample ? <time dateTime={new Date(row.sample.at).toISOString()}>{new Date(row.sample.at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time> : "—"}</td>
        <td className="px-4 py-3"><Link href={`/studio/analytics?video=${encodeURIComponent(row.id)}`} prefetch={false} className="text-accent-2 hover:underline">Phân tích</Link></td>
      </tr>)}</tbody>
    </table>
  </div>;
}
