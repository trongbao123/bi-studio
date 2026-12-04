import { DailyViews } from "./daily-views";
import { readPublicationDiagnosis } from "./analyst-report";
import Link from "next/link";
import { readHistoricalReach } from "@/lib/reach-history";
import { ReachControl } from "./reach-control";
import { findDrops } from "@/lib/crew/analyst";
import { publicationTraffic, publicationDailyMetrics, publishedThumbnailReach, retentionCurve, viewerDemographics } from "@/lib/youtube-analytics";
import { YoutubeAuthError } from "@/lib/youtube";

type Publication = { id: string; channel: string; title: string; format: string; duration: number | null };

const percent = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 1 });
const trafficLabels: Record<string,string> = { RELATED_VIDEO: "Video đề xuất", YT_SEARCH: "Tìm kiếm YouTube", SHORTS: "Bảng tin Shorts", EXT_URL: "Trang web bên ngoài", NO_LINK_OTHER: "Trực tiếp hoặc không xác định", SUBSCRIBER: "Các tính năng duyệt xem", YT_CHANNEL: "Trang kênh", PLAYLIST: "Danh sách phát" };
const genders: Record<string, string> = { male: "Nam", female: "Nữ", user_specified: "Tự khai báo" };
const panel = "space-y-2 rounded-md border border-border bg-surface-1 p-3";

async function readReport<T>(read: Promise<T>) {
  try {
    return { data: await read, error: null, reconnect: false };
  } catch (error) {
    const reconnect = error instanceof YoutubeAuthError;
    return { data: null, reconnect, error: reconnect ? "Cần kết nối lại YouTube." : "Chưa đọc được báo cáo. Vui lòng thử lại." };
  }
}

export async function PublicationInsights({ publication, range }: { publication: Publication; range?: string }) {
  const { channel, id, duration } = publication;
  const periods = new Map<string, 7 | 28>([["7", 7], ["28", 28]]);
  const days = range === "all" ? null : periods.get(range ?? "") ?? 28;
  const [retention, demographics, reach, historical, daily, diagnosis, traffic] = await Promise.all([
    readReport(retentionCurve(channel, id)),
    readReport(viewerDemographics(channel, id)),
    readReport(publishedThumbnailReach(channel, id)),
    readReport(readHistoricalReach(channel, id)),
    readReport(publicationDailyMetrics(channel, id, days)),
    readReport(readPublicationDiagnosis(channel, id)),
    readReport(publicationTraffic(channel, id, days)),
  ]);
  const points = retention.data ?? [];
  const ceiling = Math.max(1, ...points.map(point => point.watch));
  const drops = duration && points.length ? findDrops(points, duration, 1) : [];
  const peakDrop = drops[0];
  return <section aria-label="Phân tích bản đăng" className="space-y-3">
    <Link href="/studio/analytics" className="text-sm text-accent-2 hover:underline">← Danh sách bản đăng</Link>
    <header className="flex flex-wrap items-center gap-4 py-3">
      <img alt="" width="144" height="81" className="rounded-md object-cover" src={`https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg`} />
      <div className="min-w-0 flex-1"><p className="text-sm text-muted">{publication.format}</p><h2 className="text-xl font-semibold">{publication.title}</h2></div>
      <a className="text-sm text-accent-2" href={`https://studio.youtube.com/video/${encodeURIComponent(id)}/analytics/tab-overview/period-default`}>Xem 48 giờ trong YouTube Studio ↗</a>
    </header>
    <nav aria-label="Khoảng thời gian tổng quan" className="flex flex-wrap gap-2">{([7, 28, null] as const).map(period =>
      <Link key={period ?? "all"} aria-current={period === days ? "page" : undefined} prefetch={false} className={`rounded-md border border-border px-3 py-2 text-sm ${period === days ? "bg-surface-3 font-semibold" : "text-muted"}`} href={`?video=${encodeURIComponent(id)}&range=${period ?? "all"}`}>{period ? period + " ngày" : "Từ khi xuất bản"}</Link>)}</nav>
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
    <section className={panel}><h3 className="font-semibold">Hiệu suất theo ngày</h3>
      {daily.data?.length ? <>
        <dl className="grid grid-cols-3 gap-3 border-b border-border py-3">{[
          ["Lượt xem",daily.data.reduce((n,r)=>n+r.views,0)],
          ["Giờ xem",daily.data.reduce((n,r)=>n+r.minutes,0)/60],
          ["Đăng ký ròng",daily.data.reduce((n,r)=>n+r.subscribers,0)],
        ].map(([label,value])=><div key={label}><dt className="text-muted">{label}</dt><dd className="text-xl font-semibold">{value.toLocaleString("vi-VN",{maximumFractionDigits:2})}</dd></div>)}</dl>
        <DailyViews key={id + ":" + days} rows={daily.data} />
      </> : <p>{daily.error ?? "Chưa có số liệu ngày trong khoảng đã chọn."}</p>}
    </section>
    <section className={panel}><h3 className="font-semibold">Người xem tìm thấy video ở đâu?</h3>
      {traffic.data?.length ? <ul className="divide-y divide-border">{traffic.data.map(row =>
        <li key={row.source} className="flex justify-between gap-4 py-2"><span>{trafficLabels[row.source] ?? row.source}</span><span className="tabular-nums">{row.views.toLocaleString("vi-VN")} lượt xem</span></li>)}</ul> : <p>{traffic.error ?? "Chưa có số liệu nguồn truy cập trong kỳ này."}</p>}
    </section>
    </div>
    <section className={panel}><h3 className="font-semibold">Nhận định của AI Analyst</h3>
      <p>{diagnosis.data?.insight ?? diagnosis.error ?? (diagnosis.data?.belowThreshold ? "Đã kiểm tra đường giữ chân. Mức giảm chưa đạt ngưỡng để yêu cầu AI phân tích." : "Chưa có nhận định AI được lưu cho bản đăng này.")}</p>
      {diagnosis.data?.recommendation && <p>Đề xuất thử nghiệm · {diagnosis.data.recommendation}</p>}
    </section>
    <div className="grid items-start gap-4 text-sm xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <section className={panel}><h3 className="font-semibold">Giữ chân theo thời lượng</h3>
        {points.length ? <>
          <svg role="img" aria-label="Tỷ lệ xem theo phần trăm thời lượng" viewBox="0 0 100 34" className="h-48 w-full text-cyan-400" preserveAspectRatio="none">
            <polyline fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" points={points.map(point => `${point.ratio * 100},${32 - point.watch / ceiling * 30}`).join(" ")} />
          </svg>
          <div className="flex justify-between text-sm text-muted"><span>Đầu video</span><span>Cuối video</span></div>
          {peakDrop && <p>Điểm rơi đo được · Xem lại giây {Math.round(peakDrop.at)}. Tỷ lệ xem giảm {(peakDrop.drop * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} điểm % trong cửa sổ 5% thời lượng.</p>}
          <details><summary>Số đo theo đoạn</summary><ul className="grid gap-1 py-2 sm:grid-cols-2">{points.map(point => <li key={point.ratio}>{percent.format(point.ratio)} thời lượng · {percent.format(point.watch)} tỷ lệ xem</li>)}</ul></details>
        </> : <p>{retention.error ?? (retention.data === null ? "Cần quyền YouTube Analytics." : "YouTube chưa trả dữ liệu giữ chân.")}</p>}
      </section>
      <section className={panel}><h3 className="font-semibold">Khán giả · 28 ngày</h3>
        {demographics.data?.length ? <table className="w-full"><caption className="sr-only">Tỷ trọng khán giả đã đăng nhập theo nhóm tuổi và giới tính</caption>
          <thead className="text-left text-xs text-muted"><tr><th>Tuổi</th><th>Giới tính</th><th>Tỷ trọng</th></tr></thead>
          <tbody>{demographics.data.map(row => <tr key={row.age + row.gender}><td>{row.age.replace(/^age/, "")}</td><td>{genders[row.gender] ?? row.gender}</td><td>{percent.format(row.percent / 100)}</td></tr>)}</tbody>
        </table> : <p>{demographics.error ?? (demographics.data === null ? "Cần quyền YouTube Analytics." : "Chưa có nhóm đủ dữ liệu để hiển thị. YouTube có thể ẩn nhóm để bảo vệ quyền riêng tư.")}</p>}
      </section>
      <section className={panel}><h3 className="font-semibold">CTR ảnh thu nhỏ</h3>
        {reach.data ? <><strong className="text-xl">{percent.format(reach.data.ctrFraction)}</strong><p>{reach.data.impressions.toLocaleString("vi-VN")} lượt hiển thị trong tối đa 7 báo cáo ngày gần nhất có sẵn.</p></> : <p>{reach.error ?? "Chưa có số đo CTR từ báo cáo Reach của kênh."}</p>}
        {historical.data && <p className="mt-2">Báo cáo lịch sử · {historical.data.firstDay} – {historical.data.lastDay} · CTR {percent.format(historical.data.ctrFraction)} trên {historical.data.impressions.toLocaleString("vi-VN")} lượt hiển thị.</p>}
        {reach.data ? <a className="block text-accent-2" href={`https://studio.youtube.com/video/${encodeURIComponent(id)}/edit`}>Xem lại tiêu đề và ảnh thu nhỏ trong YouTube Studio</a> : !reach.reconnect && <ReachControl channel={channel} />}
        <a className="text-accent-2" href="https://developers.google.com/youtube/reporting/v1/reports/channel_reports#reach-reports">Nguồn YouTube Reporting</a>
      </section>
    </div>
    <div className="flex flex-wrap gap-4 text-xs text-muted"><a href="https://developers.google.com/youtube/analytics/channel_reports">Nguồn YouTube Analytics</a>
      {(reach.reconnect || retention.data === null || demographics.data === null) && <a href={`/api/youtube/connect?channel=${encodeURIComponent(channel)}`}>Kết nối lại kênh</a>}
    </div>
  </section>;
}
