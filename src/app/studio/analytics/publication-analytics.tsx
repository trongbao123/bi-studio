"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useLive } from "@/lib/live/store";
import type { YtStat } from "@/lib/live/types";
import { AnalyticsSortKey } from "./enums/AnalyticsSortKey.enum";

/** Số đo hiển thị của một bản đăng; `null` = chưa có số. */
type Insight = {
  /** CTR (%) trong cửa sổ insights. */
  ctr: number | null;
  /** % xem trung bình trong cửa sổ insights. */
  avgViewPct: number | null;
  /** % người xem còn ở phút 2. */
  min2: number | null;
  /** % người xem còn ở phút 5. */
  min5: number | null;
};
type Publication = { id: string; episodeId: number; project: string; title: string; format: string; publishAt: string | null; initial: YtStat | null; insight: Insight };
type Row = Publication & { sample: YtStat | null };

/** Khớp `CTR_WINDOW_DAYS` ở src/lib/video-insights-snapshot.ts — không import thẳng module đó (nó kéo theo @/db, chỉ chạy server). */
const INSIGHT_WINDOW_DAYS = 28;
/** Cột phụ: ẩn trên màn hẹp (điện thoại), xem đủ khi bấm "Phân tích" vào trang chi tiết. */
const SECONDARY_COL = "hidden sm:table-cell";
const RETENTION_ICON_SIZE = 12;
const PERCENT_SCALE = 100;

/** Cột sắp xếp được của bảng và nhãn tiêu đề. */
const COLUMNS: { key: AnalyticsSortKey; label: string; secondary?: boolean }[] = [
  { key: AnalyticsSortKey.Views, label: "Lượt xem" },
  { key: AnalyticsSortKey.Ctr, label: `CTR (${INSIGHT_WINDOW_DAYS} ngày)`, secondary: true },
  { key: AnalyticsSortKey.AvgViewPct, label: `% xem TB (${INSIGHT_WINDOW_DAYS} ngày)`, secondary: true },
  { key: AnalyticsSortKey.Min2, label: "Còn ở phút 2", secondary: true },
  { key: AnalyticsSortKey.Min5, label: "Còn ở phút 5", secondary: true },
  { key: AnalyticsSortKey.PublishAt, label: "Ngày đăng", secondary: true },
  { key: AnalyticsSortKey.SyncedAt, label: "Đồng bộ", secondary: true },
];

/** `null`/`undefined` luôn xếp CUỐI bất kể tăng hay giảm — "chưa đo" không nên trộn vào giữa dãy số thật. */
const MISSING_SENTINEL = -1;
/** Cách lấy giá trị so sánh của từng cột; `null`/`undefined` = chưa đo. */
const SORT_VALUES: Record<AnalyticsSortKey, (row: Row) => number | null | undefined> = {
  [AnalyticsSortKey.Views]: (row) => row.sample?.views,
  [AnalyticsSortKey.Ctr]: (row) => row.insight.ctr,
  [AnalyticsSortKey.AvgViewPct]: (row) => row.insight.avgViewPct,
  [AnalyticsSortKey.Min2]: (row) => row.insight.min2,
  [AnalyticsSortKey.Min5]: (row) => row.insight.min5,
  [AnalyticsSortKey.PublishAt]: (row) => (row.publishAt ? Date.parse(row.publishAt) : null),
  [AnalyticsSortKey.SyncedAt]: (row) => row.sample?.at,
};

/** Giá trị so sánh của cột; chưa đo thì `MISSING_SENTINEL`. */
function sortValue(row: Row, key: AnalyticsSortKey): number {
  return SORT_VALUES[key](row) ?? MISSING_SENTINEL;
}

const percentCell = (value: number | null) => value == null ? <span className="text-muted">—</span> : <span className="tabular font-semibold">{value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%</span>;

/** Bảng video sắp xếp được theo view/CTR/%xem/giữ chân/ngày đăng/đồng bộ — kiểu bảng YouTube Studio Analytics. Chưa có số đo → "—", đẩy xuống cuối khi sắp xếp. Cột phụ ẩn trên điện thoại. */
export function PublicationAnalytics({ publications }: { publications: Publication[] }) {
  const { stats } = useLive();
  const [sort, setSort] = useState<{ key: AnalyticsSortKey; desc: boolean }>({ key: AnalyticsSortKey.Views, desc: true });
  const rows = useMemo<Row[]>(() => {
    const withSample = publications.map((publication) => {
      const live = stats?.videos[publication.id];
      const sample = live && live.at >= (publication.initial?.at ?? 0) ? live : publication.initial;
      return { ...publication, sample };
    });
    const missingLast = (row: Row) => (sortValue(row, sort.key) === MISSING_SENTINEL ? 1 : 0);
    const sorted = [...withSample].sort((a, b) => missingLast(a) - missingLast(b) || sortValue(b, sort.key) - sortValue(a, sort.key));
    return sort.desc ? sorted : [...sorted.filter((row) => !missingLast(row)).reverse(), ...sorted.filter(missingLast)];
  }, [publications, stats, sort]);
  const peak = Math.max(1, ...rows.map((row) => row.sample?.views ?? 0));
  const toggleSort = (key: AnalyticsSortKey) => setSort((prev) => ({ key, desc: prev.key === key ? !prev.desc : true }));

  return <>
    <ul className="divide-y divide-border sm:hidden">{rows.map(row => <li key={row.episodeId + ":" + row.id}>
      <Link prefetch={false} href={`/studio/analytics?video=${encodeURIComponent(row.id)}`} className="flex min-h-16 items-center gap-3 py-3">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-muted">{row.project} · {row.format}</span>
          <span className="line-clamp-2 text-base font-medium leading-snug">{row.title}</span>
          {row.insight.ctr != null && <span className="block text-sm text-muted">CTR {row.insight.ctr.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%</span>}
        </span>
        <span className="shrink-0 text-right">
          {row.sample ? <span className="tabular block text-xl font-bold">{row.sample.views.toLocaleString("vi-VN")}</span> : <span className="block text-base text-muted">Chưa đo</span>}
          {row.sample && <span className="text-sm text-muted">lượt xem</span>}
        </span>
      </Link>
    </li>)}</ul>
    <div className="relative hidden overflow-x-auto sm:block">
    <table className="w-full text-left text-sm">
      <thead className="bg-white/[.04] text-sm font-semibold text-muted">
        <tr>
          <th scope="col" className="px-3 py-2 whitespace-nowrap">Dự án / tập</th>
          <th scope="col" className={`px-3 py-2 whitespace-nowrap ${SECONDARY_COL}`}>Định dạng</th>
          {COLUMNS.map(({ key, label, secondary }) => (
            <th key={key} scope="col" className={`px-3 py-2 whitespace-nowrap ${secondary ? SECONDARY_COL : ""}`}>
              <button type="button" onClick={() => toggleSort(key)} className="flex items-center gap-1 whitespace-nowrap hover:text-foreground">
                {label} {sort.key === key && (sort.desc ? <ArrowDown size={RETENTION_ICON_SIZE} aria-hidden="true" /> : <ArrowUp size={RETENTION_ICON_SIZE} aria-hidden="true" />)}
              </button>
            </th>
          ))}
          <th scope="col" className="px-3 py-2 whitespace-nowrap"><span className="sr-only">Báo cáo</span></th>
        </tr>
      </thead>
      <tbody>{rows.map(row => <tr key={row.episodeId + ":" + row.id} className="border-t border-border hover:bg-white/[.03]">
        <td className="min-w-56 max-w-sm px-3 py-2">
          <small className="block truncate text-sm text-muted">{row.project}</small>
          <Link prefetch={false} href={`/studio/analytics?video=${encodeURIComponent(row.id)}`} title={row.title} className="line-clamp-1 font-medium hover:underline">{row.title}</Link>
        </td>
        <td className={`whitespace-nowrap px-3 py-2 text-muted ${SECONDARY_COL}`}>{row.format}</td>
        <td className="min-w-32 whitespace-nowrap px-3 py-2 tabular-nums">{row.sample ? <>
          <span className="font-semibold text-foreground">{row.sample.views.toLocaleString("vi-VN")}</span>
          <div aria-hidden="true" className="mt-1 h-0.5 rounded bg-surface-3"><div className="h-full rounded bg-accent-2" style={{ width: `${row.sample.views / peak * PERCENT_SCALE}%` }} /></div>
        </> : <span className="text-muted">Chưa đo</span>}</td>
        <td className={`whitespace-nowrap px-3 py-2 tabular-nums ${SECONDARY_COL}`}>{percentCell(row.insight.ctr)}</td>
        <td className={`whitespace-nowrap px-3 py-2 tabular-nums ${SECONDARY_COL}`}>{percentCell(row.insight.avgViewPct)}</td>
        <td className={`whitespace-nowrap px-3 py-2 tabular-nums ${SECONDARY_COL}`}>{percentCell(row.insight.min2)}</td>
        <td className={`whitespace-nowrap px-3 py-2 tabular-nums ${SECONDARY_COL}`}>{percentCell(row.insight.min5)}</td>
        <td className={`whitespace-nowrap px-3 py-2 text-sm text-muted ${SECONDARY_COL}`}>{row.publishAt ? <time dateTime={row.publishAt}>{new Date(row.publishAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time> : "—"}</td>
        <td className={`whitespace-nowrap px-3 py-2 text-sm text-muted ${SECONDARY_COL}`}>{row.sample ? <time dateTime={new Date(row.sample.at).toISOString()}>{new Date(row.sample.at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</time> : "—"}</td>
        <td className="whitespace-nowrap px-3 py-2"><Link href={`/studio/analytics?video=${encodeURIComponent(row.id)}`} prefetch={false} className="text-sm text-gold hover:underline">Chi tiết</Link></td>
      </tr>)}</tbody>
    </table>
    </div>
  </>;
}
