import Link from "next/link";
import { readHistoricalReach } from "@/lib/reach-history";
import { ReachControl } from "./reach-control";
import { findDrops } from "@/lib/crew/analyst";
import { publishedThumbnailReach, retentionCurve, viewerDemographics } from "@/lib/youtube-analytics";
import { YoutubeAuthError } from "@/lib/youtube";

type Publication = { id: string; channel: string; title: string; format: string; duration: number | null };

const percent = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 1 });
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

export async function PublicationInsights({ publication }: { publication: Publication }) {
  const { channel, id, duration } = publication;
  const [retention, demographics, reach, historical] = await Promise.all([
    readReport(retentionCurve(channel, id)),
    readReport(viewerDemographics(channel, id)),
    readReport(publishedThumbnailReach(channel, id)),
    readReport(readHistoricalReach(channel, id)),
  ]);
  const points = retention.data ?? [];
  const ceiling = Math.max(1, ...points.map(point => point.watch));
  const drops = duration && points.length ? findDrops(points, duration, 1) : [];
  const peakDrop = drops[0];
  return <section aria-label="Phân tích bản đăng" className="space-y-3">
    <header className="flex items-center justify-between gap-3"><h2 className="font-semibold">{publication.title} · {publication.format}</h2><Link href="/studio/analytics" className="text-sm text-accent-2">Đóng phân tích</Link></header>
    <div className="grid gap-3 text-sm lg:grid-cols-3">
      <section className={panel}><h3 className="font-semibold">Giữ chân theo thời lượng</h3>
        {points.length ? <>
          <svg role="img" aria-label="Tỷ lệ xem theo phần trăm thời lượng" viewBox="0 0 100 34" className="h-24 w-full text-cyan-400" preserveAspectRatio="none">
            <polyline fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" points={points.map(point => `${point.ratio * 100},${32 - point.watch / ceiling * 30}`).join(" ")} />
          </svg>
          <div className="flex justify-between text-xs text-muted"><span>Đầu video</span><span>Cuối video</span></div>
          {peakDrop && <p>Analyst · Xem lại giây {Math.round(peakDrop.at)}. Tỷ lệ xem giảm {(peakDrop.drop * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} điểm % trong cửa sổ 5% thời lượng.</p>}
          <details><summary>Số đo theo đoạn</summary><ul className="max-h-40 overflow-auto">{points.map(point => <li key={point.ratio}>{percent.format(point.ratio)} thời lượng · {percent.format(point.watch)} tỷ lệ xem</li>)}</ul></details>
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
