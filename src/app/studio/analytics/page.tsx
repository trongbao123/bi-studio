import { companionUploads } from "@/lib/companion-schedule";
import { readHistoryReelPlays } from "@/lib/facebook";
import { PageHeader } from "@/components/page-header";
import { dedupePublicationsByVideoId } from "./dedupe";
import { PublicationInsights } from "./publication-insights";
import { PublicationAnalytics } from "./publication-analytics";
import { and, desc, eq, isNotNull, or } from "drizzle-orm";
import { connection } from "next/server";
import { Suspense } from "react";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { channelOptions, viewChannel, visibleChannelFilter } from "@/lib/channel-filter";
import { readVideoInsightsSnapshot } from "@/lib/video-insights-snapshot";
import { currentPublicationMeta, currentLegacyShort, readStatsSnapshot, RECENT_PUBLISHED_EPISODES_PER_CHANNEL } from "@/lib/youtube-stats";
import { needsReconnect } from "@/lib/youtube";
import { youtubeIdFromUrl } from "@/lib/youtube-sync";
import { readVidiqStats } from "@/lib/vidiq-stats";

type Query = Promise<{ video?: string | string[]; range?: string; reel?: string }>;

export default function StudioAnalyticsPage({ searchParams }: { searchParams?: Query } = {}) {
  return (
    <section className="space-y-5">
      <PageHeader eyebrow="Phân tích" title="Thống kê phát hành" description="View, giữ chân và CTR — số liệu YouTube của các tập đã đăng." />
      <Suspense fallback={<p role="status" className="card text-sm text-muted">Đang tải số liệu YouTube…</p>}>
        <PublishedEpisodeAnalytics searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function YoutubeChannels() {
  await connection();
  const channels = await channelOptions(["lich-su", "chuyen-doi"]);
  const reconnect = await Promise.all(channels.map(({ key }) => needsReconnect(key)));
  return <ul className="divide-y divide-border text-sm">
    {channels.map(({ key, name, youtubeId }, index) => {
      const requiresConnection = reconnect[index] || !youtubeId;
      return (
        <li key={key} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
          <span className="font-medium">{name}</span>
          {requiresConnection
            ? <a className="chip chip-warn" href={`/api/youtube/connect?channel=${encodeURIComponent(key)}`}>Kết nối YouTube</a>
            : <a className="text-xs text-accent-2 hover:underline" href={`https://www.youtube.com/channel/${encodeURIComponent(youtubeId)}`}>Mở kênh</a>}
        </li>
      );
    })}
  </ul>;
}

async function PublishedEpisodeAnalytics({ searchParams }: { searchParams?: Query }) {
  await connection();
  const channel = await viewChannel();
  const [stats, vidiq, insights, episodes] = await Promise.all([
    readStatsSnapshot(),
    readVidiqStats(),
    readVideoInsightsSnapshot(),
    db().select({
      id: videos.id, title: chapters.title, project: series.title, long: videos.youtubeVideoId,
      meta: currentPublicationMeta, short: currentLegacyShort, url: videos.youtubeUrl, channel: series.channel, duration: videos.durationSec, publishAt: videos.publishAt,
    }).from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .innerJoin(series, eq(series.id, chapters.seriesId))
      .where(and(visibleChannelFilter(channel), or(isNotNull(videos.youtubeVideoId), isNotNull(videos.youtubeShortId), isNotNull(videos.youtubeUrl))))
      .orderBy(desc(videos.id)).limit(RECENT_PUBLISHED_EPISODES_PER_CHANNEL),
  ]);


  const publications = dedupePublicationsByVideoId(episodes.flatMap(episode => {
    const formats = [["Video dài", episode.long ?? youtubeIdFromUrl(episode.url)], ...companionUploads(episode.meta, episode.short).map(clip => [`Short ${clip.index + 1}`, clip.id] as const)] as const;
    return formats.flatMap(([format, id]) => id ? [{
      id, episodeId: episode.id, project: episode.project, title: episode.title, channel: episode.channel, duration: format === "Video dài" ? episode.duration : null,
      publishAt: episode.publishAt?.toISOString() ?? null, format, initial: stats.videos[id] ?? null,
      // Nguồn CTR/%xem TB: videoStats() của CHÍNH kênh (lich-su/chuyen-doi, đồng bộ sẵn trong cron) ưu tiên trước,
      // vidIQ (chỉ phủ kênh "main" đã dừng) dự phòng. Giữ chân 30s/1p luôn từ cùng snapshot — không gọi YouTube lúc mở trang.
      insight: {
        ctr: insights[id]?.ctr ?? vidiq.videos[id]?.ctr ?? null,
        avgViewPct: insights[id]?.avgViewPct ?? vidiq.videos[id]?.avgViewPct ?? null,
        sec30: insights[id]?.sec30 ?? null,
        sec60: insights[id]?.sec60 ?? null,
      },
    }] : []);
  }));
  const query = await searchParams;
  const reels = episodes.flatMap(episode => episode.channel === "lich-su" ? (episode.meta?.companionShort?.clips ?? []).flatMap(clip =>
    clip.facebookReel?.id ? [{ id: clip.facebookReel.id, title: clip.title, episodeId: episode.id }] : []) : []);
  const selectedReel = reels.find(reel => reel.id === query?.reel);
  const selectedId = query?.video;
  const selected = publications.find(publication => publication.id === selectedId);
  if (selected) return <Suspense key={selected.id} fallback={<p role="status">Đang tải báo cáo của bản đăng…</p>}>
    <PublicationInsights publication={selected} range={query?.range} />
  </Suspense>;
  return <div className="space-y-4">
      <section id="youtube-channels" aria-labelledby="youtube-channels-title" className="card scroll-mt-20">
        <h2 id="youtube-channels-title" className="mb-2 text-sm font-semibold">Kênh YouTube</h2>
        <Suspense fallback={<p role="status" className="text-sm text-muted">Đang đọc kênh…</p>}>
          <YoutubeChannels />
        </Suspense>
      </section>
      <ChannelOverview publications={publications} />
    <h2 className="text-sm font-semibold text-muted">YouTube · {publications.filter(item => item.format.startsWith("Short")).length} Shorts</h2>
    {publications.length ? <PublicationAnalytics publications={publications} /> : <p className="card text-sm text-muted">Chưa có bản đăng YouTube.</p>}
    {channel !== "chuyen-doi" && <section className="card space-y-2">
      <h2 className="text-sm font-semibold">Facebook Reels · {reels.length} bản có liên kết</h2>
      {reels.length === 0 && <p className="text-sm text-muted">Chưa ghi nhận Reel của kênh lịch sử trong các tập đang thống kê.</p>}
      {reels.map(reel => <div key={reel.id} className="flex flex-wrap items-center gap-4 border-t border-border py-2 text-sm">
        <a className="hover:underline" href={`/videos/${reel.episodeId}`}>#{reel.episodeId} · {reel.title}</a>
        <a className="text-accent-2 hover:underline" href={`https://www.facebook.com/reel/${encodeURIComponent(reel.id)}`}>Mở Reel</a>
        <a className="text-accent-2 hover:underline" href={`?reel=${encodeURIComponent(reel.id)}#reel-plays`}>Xem lượt phát</a>
      </div>)}
      {selectedReel && <Suspense fallback={<p>Đang đọc số liệu Meta…</p>}><ReelPlays id={selectedReel.id} title={selectedReel.title} /></Suspense>}
    </section>}
  </div>;
}

type Publication = { id: string; episodeId: number; title: string; format: string; publishAt: string | null; initial: { views: number } | null };
/** Video đăng chưa đủ thời gian này thì view còn thấp vì MỚI, không phải vì YẾU — loại khỏi so sánh "yếu nhất". */
const MS_PER_HOUR = 3_600_000;
const HOURS_PER_DAY = 24;
const MS_PER_DAY = HOURS_PER_DAY * MS_PER_HOUR;
const DAYS_BEFORE_COUNTING_AS_WEAK = 3;
const MIN_AGE_FOR_WORST_MS = DAYS_BEFORE_COUNTING_AS_WEAK * MS_PER_DAY;

/**
 * Tổng quan kênh kiểu YouTube Studio: tổng lượt xem (số liệu đã đồng bộ, không gọi thêm API),
 * video đang kéo kênh lên (nhiều view nhất) và video yếu nhất trong cùng tập dữ liệu — để chủ kênh
 * biết ngay hiệu suất chung trước khi vào xem từng video. "Yếu nhất" chỉ so Video dài với nhau (Short
 * lượt xem tự nhiên cao hơn hẳn) và bỏ qua video đăng chưa đủ `MIN_AGE_FOR_WORST_MS`.
 */
function ChannelOverview({ publications }: { publications: Publication[] }) {
  const measured = publications.filter((p): p is Publication & { initial: { views: number } } => p.initial !== null);
  if (!measured.length) return null;
  const totalViews = measured.reduce((sum, p) => sum + p.initial.views, 0);
  const best = measured.reduce((a, b) => (b.initial.views > a.initial.views ? b : a));
  const now = new Date().getTime();
  const worstCandidates = measured.filter((p) => p.format === "Video dài" && p.publishAt && now - new Date(p.publishAt).getTime() >= MIN_AGE_FOR_WORST_MS);
  const worst = worstCandidates.length ? worstCandidates.reduce((a, b) => (b.initial.views < a.initial.views ? b : a)) : null;
  return (
    <section aria-label="Tổng quan kênh" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="card !p-4">
        <p className="text-xs text-muted">Tổng lượt xem</p>
        <p className="tabular mt-1 text-2xl font-extrabold text-foreground">{totalViews.toLocaleString("vi-VN")}</p>
        <p className="mt-1 text-xs text-muted">{measured.length} bản đăng có số liệu, trong 50 tập gần nhất</p>
      </div>
      <a href={`?video=${encodeURIComponent(best.id)}`} className="lift card !p-4 block">
        <p className="text-xs text-muted">Kéo kênh lên nhiều nhất</p>
        <p className="mt-1 truncate text-sm font-semibold">{best.title}</p>
        <p className="tabular mt-1 text-lg font-bold text-accent-2">{best.initial.views.toLocaleString("vi-VN")} lượt xem</p>
      </a>
      {worst && (
        <a href={`?video=${encodeURIComponent(worst.id)}`} className="lift card !p-4 block">
          <p className="text-xs text-muted">Yếu nhất — nên xem lại</p>
          <p className="mt-1 truncate text-sm font-semibold">{worst.title}</p>
          <p className="tabular mt-1 text-lg font-bold text-danger">{worst.initial.views.toLocaleString("vi-VN")} lượt xem</p>
        </a>
      )}
    </section>
  );
}

async function ReelPlays({ id, title }: { id: string; title: string }) {
  const plays = await readHistoryReelPlays(id).catch(() => null);
  return <p id="reel-plays">{title} · {plays === null ? "Chưa đọc được lượt phát từ Meta" : `${plays.toLocaleString("vi-VN")} lượt phát trên Facebook`}</p>;
}
