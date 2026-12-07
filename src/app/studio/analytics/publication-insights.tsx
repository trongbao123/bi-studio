import { DailyViews, RetentionCursor } from "./daily-views";
import { readPublicationDiagnosis } from "./analyst-report";
import Link from "next/link";
import { readHistoricalReach } from "@/lib/reach-history";
import { readRetentionCurve, type RetentionRecord } from "@/lib/retention-store";
import { RetentionCurve } from "./retention-curve";
import { ReachControl } from "./reach-control";
import { findDrops } from "@/lib/crew/analyst";
import { publicationTraffic, publicationDailyMetrics, publishedThumbnailReach, retentionCurve, viewerDemographics } from "@/lib/youtube-analytics";
import { YoutubeAuthError } from "@/lib/youtube";

type Publication = { id: string; channel: string; title: string; format: string; duration: number | null };

const percent = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 1 });
/** Hệ toạ độ SVG đường giữ chân: 0–100 ngang (% thời lượng), 0–34 dọc (viewBox), vẽ trong vùng cao `RETENTION_PLOT_HEIGHT` tính từ `RETENTION_BASELINE_Y`. */
const RETENTION_VIEWBOX_WIDTH = 100;
const RETENTION_VIEWBOX_HEIGHT = 34;
const RETENTION_BASELINE_Y = 32;
const RETENTION_PLOT_HEIGHT = 30;
/** Bề rộng vùng bắt hover/tooltip tại mỗi điểm đo (đơn vị toạ độ SVG) — đặt giữa điểm nên lùi nửa bề rộng. */
const RETENTION_HOVER_WIDTH = 1;
const PERCENT_SCALE = 100;
const trafficLabels: Record<string,string> = { YT_OTHER_PAGE: "Liên kết khác trên YouTube", ADVERTISING: "Quảng cáo", ANNOTATION: "Chú thích trên video", CAMPAIGN_CARD: "Thẻ quảng bá", END_SCREEN: "Màn hình kết thúc", HASHTAGS: "Trang hashtag", LIVE_REDIRECT: "Chuyển tiếp từ buổi phát trực tiếp", NO_LINK_EMBEDDED: "Video nhúng trên website", NOTIFICATION: "Thông báo YouTube", PRODUCT_PAGE: "Trang sản phẩm", PROMOTED: "Quảng bá của YouTube", SOUND_PAGE: "Trang âm thanh Shorts", VIDEO_REMIXES: "Video phối lại", WATCH_WITH: "Buổi xem cùng nhà sáng tạo", RELATED_VIDEO: "Video đề xuất", YT_SEARCH: "Tìm kiếm YouTube", SHORTS: "Bảng tin Shorts", EXT_URL: "Trang web bên ngoài", NO_LINK_OTHER: "Trực tiếp hoặc không xác định", SUBSCRIBER: "Các tính năng duyệt xem", YT_CHANNEL: "Trang kênh", PLAYLIST: "Danh sách phát" };
const genders: Record<string, string> = { male: "Nam", female: "Nữ", user_specified: "Tự khai báo" };
const panel = "card space-y-2";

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
  const [retention, storedRetention, demographics, reach, historical, daily, diagnosis, traffic] = await Promise.all([
    readReport(retentionCurve(channel, id)),
    readReport(readRetentionCurve(channel, id)),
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
  const dropRatio = peakDrop && duration ? peakDrop.at / duration : null;
  const dropPoint = dropRatio !== null && points.length
    ? points.reduce((closest, point) => (Math.abs(point.ratio - dropRatio) < Math.abs(closest.ratio - dropRatio) ? point : closest))
    : null;
  return <section aria-label="Phân tích bản đăng" className="space-y-3">
    <Link href="/studio/analytics" className="text-sm text-accent-2 hover:underline">← Danh sách bản đăng</Link>
    <header className="flex flex-wrap items-center gap-4 py-1">
      <img alt="" width="144" height="81" className="rounded-[10px] object-cover" src={`https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg`} />
      <div className="min-w-0 flex-1"><p className="eyebrow">{publication.format}</p><h2 className="mt-1 text-xl font-bold leading-snug">{publication.title}</h2></div>
      <a className="text-sm text-accent-2 hover:underline" href={`https://studio.youtube.com/video/${encodeURIComponent(id)}/analytics/tab-overview/period-default`}>Xem 48 giờ trong YouTube Studio ↗</a>
    </header>
    <nav aria-label="Khoảng thời gian tổng quan" className="seg">{([7, 28, null] as const).map(period =>
      <Link key={period ?? "all"} aria-current={period === days ? "page" : undefined} prefetch={false} className="seg-item" href={`?video=${encodeURIComponent(id)}&range=${period ?? "all"}`}>{period ? period + " ngày" : "Từ khi xuất bản"}</Link>)}</nav>
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
    <section className={panel}><h3 className="font-semibold">Hiệu suất theo ngày</h3>
      {daily.data?.length ? <>
        <dl className="grid grid-cols-3 gap-3 border-b border-border pb-3">{[
          ["Lượt xem",daily.data.reduce((n,r)=>n+r.views,0)],
          ["Giờ xem",daily.data.reduce((n,r)=>n+r.minutes,0)/60],
          ["Đăng ký ròng",daily.data.reduce((n,r)=>n+r.subscribers,0)],
        ].map(([label,value])=><div key={label}><dt className="text-xs text-muted">{label}</dt><dd className="tabular text-2xl font-extrabold text-foreground">{value.toLocaleString("vi-VN",{maximumFractionDigits:2})}</dd></div>)}</dl>
        <DailyViews key={id + ":" + days} rows={daily.data} />
      </> : <p>{daily.error ?? "Chưa có số liệu ngày trong khoảng đã chọn."}</p>}
    </section>
    <section className={panel}><h3 className="font-semibold">Người xem tìm thấy video ở đâu?</h3>
      {traffic.data?.length ? <BarSeries rows={traffic.data.map(row => ({ key: row.source, label: trafficLabels[row.source] ?? ("Nguồn khác (" + row.source + ")"), value: row.views, display: row.views.toLocaleString("vi-VN") + " lượt xem" }))} /> : <p>{traffic.error ?? "Chưa có số liệu nguồn truy cập trong kỳ này."}</p>}
    </section>
    </div>
    <section className={panel}><h3 className="font-semibold">Giữ chân theo phút</h3>
      <StoredRetention record={storedRetention.data} />
    </section>
    <section className={panel}><h3 className="font-semibold">Nhận định của AI Analyst</h3>
      <p>{diagnosis.data?.insight ?? diagnosis.error ?? (diagnosis.data?.belowThreshold ? "Đã kiểm tra đường giữ chân. Mức giảm chưa đạt ngưỡng để yêu cầu AI phân tích." : "Chưa có nhận định AI được lưu cho bản đăng này.")}</p>
      {diagnosis.data?.recommendation && <p>Đề xuất thử nghiệm · {diagnosis.data.recommendation}</p>}
    </section>
    <div className="grid items-start gap-4 text-sm xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <section className={panel}><h3 className="font-semibold">Giữ chân theo thời lượng</h3>
        {points.length ? <>
          <svg role="img" aria-label="Tỷ lệ xem theo phần trăm thời lượng, có đánh dấu điểm rơi mạnh nhất" viewBox={`0 0 ${RETENTION_VIEWBOX_WIDTH} ${RETENTION_VIEWBOX_HEIGHT}`} className="h-48 w-full text-cyan-400" preserveAspectRatio="none">
            <polyline fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" points={points.map(point => `${point.ratio * RETENTION_VIEWBOX_WIDTH},${RETENTION_BASELINE_Y - point.watch / ceiling * RETENTION_PLOT_HEIGHT}`).join(" ")} />
            {points.map(point => <rect key={point.ratio} x={point.ratio * RETENTION_VIEWBOX_WIDTH - RETENTION_HOVER_WIDTH / 2} y="0" width={RETENTION_HOVER_WIDTH} height={RETENTION_VIEWBOX_HEIGHT} fill="transparent"><title>{percent.format(point.ratio)} thời lượng · {percent.format(point.watch)} tỷ lệ xem</title></rect>)}
            {dropPoint && dropRatio !== null && <g className="text-danger">
              <line x1={dropRatio * RETENTION_VIEWBOX_WIDTH} y1="0" x2={dropRatio * RETENTION_VIEWBOX_WIDTH} y2={RETENTION_VIEWBOX_HEIGHT} stroke="currentColor" strokeWidth="0.6" strokeDasharray="2 1.5" vectorEffect="non-scaling-stroke" opacity="0.6" />
              <circle cx={dropRatio * RETENTION_VIEWBOX_WIDTH} cy={RETENTION_BASELINE_Y - dropPoint.watch / ceiling * RETENTION_PLOT_HEIGHT} r="1.8" fill="currentColor" stroke="#06070b" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
            </g>}
          </svg>
          <div className="flex justify-between text-sm text-muted"><span>Đầu video</span><span>Cuối video</span></div>
          <RetentionCursor labels={points.map(point => percent.format(point.ratio) + " thời lượng · " + percent.format(point.watch) + " tỷ lệ xem")} />
          {peakDrop && <p className="rounded-[10px] border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">● Điểm rơi đo được · Xem lại giây {Math.round(peakDrop.at)}. Tỷ lệ xem giảm {(peakDrop.drop * PERCENT_SCALE).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} điểm % trong cửa sổ 5% thời lượng.</p>}

        </> : <p>{retention.error ?? (retention.data === null ? "Cần quyền YouTube Analytics." : "YouTube chưa trả dữ liệu giữ chân.")}</p>}
      </section>
      <section className={panel}><h3 className="font-semibold">Khán giả · 28 ngày</h3>
        {demographics.data?.length ? <BarSeries rows={demographics.data.map(row => ({ key: row.age + row.gender, label: row.age.replace(/^age/, "").replace(/^65-$/, "65+") + " · " + (genders[row.gender] ?? "Khác"), value: row.percent, display: percent.format(row.percent / 100) }))} /> : <p>{demographics.error ?? (demographics.data === null ? "Cần quyền YouTube Analytics." : "Chưa có nhóm đủ dữ liệu để hiển thị. YouTube có thể ẩn nhóm để bảo vệ quyền riêng tư.")}</p>}
      </section>
      <section className={panel}><h3 className="font-semibold">CTR ảnh thu nhỏ</h3>
        {reach.data ? <><strong className="tabular block text-3xl font-extrabold text-accent-2">{percent.format(reach.data.ctrFraction)}</strong><p className="text-muted">{reach.data.impressions.toLocaleString("vi-VN")} lượt hiển thị trong tối đa 7 báo cáo ngày gần nhất có sẵn.</p></> : <p>{reach.error ?? "Chưa có số đo CTR từ báo cáo Reach của kênh."}</p>}
        {historical.data && <p className="mt-2">Báo cáo lịch sử · {historical.data.firstDay} – {historical.data.lastDay} · CTR {percent.format(historical.data.ctrFraction)} trên {historical.data.impressions.toLocaleString("vi-VN")} lượt hiển thị.</p>}
        {reach.data ? <a className="block text-accent-2" href={`https://studio.youtube.com/video/${encodeURIComponent(id)}/edit`}>Xem lại tiêu đề và ảnh thu nhỏ trong YouTube Studio</a> : !reach.reconnect && <ReachControl channel={channel} />}
        {!reach.data && <a className="block text-accent-2 hover:underline" href={`https://studio.youtube.com/video/${encodeURIComponent(id)}/analytics/tab-reach_viewers/period-default`}>Xem phạm vi tiếp cận trong YouTube Studio ↗</a>}
        <a className="text-accent-2" href="https://developers.google.com/youtube/reporting/v1/reports/channel_reports#reach-reports">Nguồn YouTube Reporting</a>
      </section>
    </div>
    <div className="flex flex-wrap gap-4 text-xs text-muted"><a href="https://developers.google.com/youtube/analytics/channel_reports">Nguồn YouTube Analytics</a>
      {(reach.reconnect || retention.data === null || demographics.data === null) && <a href={`/api/youtube/connect?channel=${encodeURIComponent(channel)}`}>Kết nối lại kênh</a>}
    </div>
  </section>;
}

function StoredRetention({ record }: { record: RetentionRecord | null }) {
  if (!record?.curve.length) return <p>Chưa có số giữ chân cho bản đăng này.</p>;
  return <RetentionCurve curve={record.curve} durationSec={record.durationSec} />;
}

function BarSeries({ rows }: { rows: { key: string; label: string; value: number; display: string }[] }) {
  const maximum = Math.max(1, ...rows.map(row => row.value));
  return <ul className="space-y-3 py-2">{rows.map(row =>
    <li key={row.key}>
      <div className="mb-1 flex justify-between gap-3"><span>{row.label}</span><span className="tabular-nums">{row.display}</span></div>
      <div aria-hidden="true" className="h-2 rounded bg-surface-3"><div className="h-full rounded bg-cyan-400" style={{ width: row.value / maximum * 100 + "%" }} /></div>
    </li>)}</ul>;
}
