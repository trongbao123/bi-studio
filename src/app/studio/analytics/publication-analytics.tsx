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
  return <div className="overflow-x-auto rounded-lg border border-border">
    <table className="w-full text-left text-sm">
      <thead className="bg-white/5 text-muted"><tr>{["Dự án / tập", "Định dạng", "Lượt xem", "Đồng bộ", "Báo cáo"].map(label => <th key={label} scope="col" className="p-3">{label}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.episodeId + ":" + row.id} className="border-t border-border">
        <td className="p-3"><small className="block text-muted">{row.project}</small><Link prefetch={false} href={`/studio/analytics?video=${encodeURIComponent(row.id)}`} className="hover:underline">{row.title}</Link></td>
        <td className="p-3">{row.format}</td>
        <td className="min-w-32 p-3 tabular-nums">{row.sample ? <>
          {row.sample.views.toLocaleString("vi-VN")}
          <div aria-hidden="true" className="mt-1 h-1 rounded bg-surface-3"><div className="h-full rounded bg-cyan-400" style={{ width: `${row.sample.views / peak * 100}%` }} /></div>
        </> : "Chưa đo"}</td>
        <td className="p-3">{row.sample ? <time dateTime={new Date(row.sample.at).toISOString()}>{new Date(row.sample.at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time> : "—"}</td>
        <td className="p-3"><Link href={`/studio/analytics?video=${encodeURIComponent(row.id)}`} prefetch={false} className="text-accent-2 hover:underline">Phân tích</Link></td>
      </tr>)}</tbody>
    </table>
  </div>;
}
