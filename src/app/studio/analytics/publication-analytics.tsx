"use client";

import Link from "next/link";
import { useLive } from "@/lib/live/store";
import type { YtStat } from "@/lib/live/types";

type Publication = { id: string; episodeId: number; project: string; title: string; format: string; initial: YtStat | null };

export function PublicationAnalytics({ publications }: { publications: Publication[] }) {
  const { stats } = useLive();
  const rows = publications.map(publication => {
    const live = stats?.videos[publication.id];
    const sample = live && live.at >= (publication.initial?.at ?? 0) ? live : publication.initial;
    return { ...publication, sample };
  });
  const peak = Math.max(1, ...rows.map(row => row.sample?.views ?? 0));
  return <div className="card !p-0 overflow-hidden overflow-x-auto">
    <table className="w-full text-left text-sm">
      <thead className="bg-white/[.04] text-xs font-semibold uppercase tracking-wide text-muted"><tr>{["Dự án / tập", "Định dạng", "Lượt xem", "Đồng bộ", "Báo cáo"].map(label => <th key={label} scope="col" className="px-4 py-2.5">{label}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.episodeId + ":" + row.id} className="border-t border-border hover:bg-white/[.03]">
        <td className="px-4 py-3"><small className="block text-muted">{row.project}</small><Link prefetch={false} href={`/studio/analytics?video=${encodeURIComponent(row.id)}`} className="font-medium hover:underline">{row.title}</Link></td>
        <td className="px-4 py-3 text-muted">{row.format}</td>
        <td className="min-w-32 px-4 py-3 tabular-nums">{row.sample ? <>
          <span className="text-base font-bold text-foreground">{row.sample.views.toLocaleString("vi-VN")}</span>
          <div aria-hidden="true" className="mt-1.5 h-1 rounded bg-surface-3"><div className="h-full rounded bg-accent-2 shadow-[0_0_8px_var(--accent-2)]" style={{ width: `${row.sample.views / peak * 100}%` }} /></div>
        </> : <span className="text-muted">Chưa đo</span>}</td>
        <td className="px-4 py-3 text-xs text-muted">{row.sample ? <time dateTime={new Date(row.sample.at).toISOString()}>{new Date(row.sample.at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time> : "—"}</td>
        <td className="px-4 py-3"><Link href={`/studio/analytics?video=${encodeURIComponent(row.id)}`} prefetch={false} className="text-accent-2 hover:underline">Phân tích</Link></td>
      </tr>)}</tbody>
    </table>
  </div>;
}
