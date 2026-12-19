import { companionUploads } from "@/lib/companion-schedule";
import { readHistoryReelPlays } from "@/lib/facebook";
import { ChannelSwitch } from "@/components/channel-switch";
import { ChannelTabs } from "@/components/studio/channel-tabs";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { dedupePublicationsByVideoId } from "./dedupe";
import { PublicationInsights } from "./publication-insights";
import { PublicationAnalytics } from "./publication-analytics";
import { and, desc, eq, isNotNull, or } from "drizzle-orm";
import { connection } from "next/server";
import { Suspense } from "react";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { channelOptions, viewChannel, visibleChannelFilter } from "@/lib/channel-filter";
import { readVideoInsightsSnapshot, type VideoInsightsSnapshot } from "@/lib/video-insights-snapshot";
import { pickBestVideo, pickWorstVideo } from "@/lib/video-highlights";
import { currentPublicationMeta, currentLegacyShort, readStatsSnapshot, RECENT_PUBLISHED_EPISODES_PER_CHANNEL } from "@/lib/youtube-stats";
import { needsReconnect } from "@/lib/youtube";
import { youtubeIdFromUrl } from "@/lib/youtube-sync";
import { readVidiqStats } from "@/lib/vidiq-stats";

type Query = Promise<{ video?: string | string[]; range?: string; reel?: string }>;

export default function StudioAnalyticsPage({ searchParams }: { searchParams?: Query } = {}) {
  return (
    <div className="page-wrap space-y-4">
      <Suspense fallback={<><ListHeader /><p role="status" className="glass rounded-2xl p-4 text-base text-muted">Đang tải số liệu YouTube…</p></>}>
        <PublishedEpisodeAnalytics searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function ListHeader() {
  return <>
    <PageHeader title="Hiệu quả kênh" action={<Suspense fallback={null}><ChannelSwitch /></Suspense>} />
    <ChannelTabs />
  </>;
}

async function YoutubeChannels() {
  await connection();
  const channels = await channelOptions(["lich-su", "chuyen-doi"]);
  const reconnect = await Promise.all(channels.map(({ key }) => needsReconnect(key)));
  return <ul className="space-y-1 text-base">
    {channels.map(({ key, name, youtubeId }, index) => {
      const requiresConnection = reconnect[index] || !youtubeId;
      return (
        <li key={key} className="flex min-h-11 items-center justify-between gap-3">
          <span className="font-medium">{name}</span>
          {requiresConnection
            ? <a className="chip chip-warn !text-sm" href={`/api/youtube/connect?channel=${encodeURIComponent(key)}`}>Cần kết nối YouTube</a>
            : <a className="text-sm text-gold hover:underline" href={`https://www.youtube.com/channel/${encodeURIComponent(youtubeId)}`}>Mở kênh</a>}
        </li>
      );
    })}
  </ul>;
}

/** Số của nguồn ưu tiên nếu có, không thì số dự phòng, không thì `null`. */
function preferKnown(preferred: number | null | undefined, fallback: number | null | undefined): number | null {
  if (preferred != null) return preferred;

  return fallback ?? null;
}

/**
 * Số đo hiển thị của một bản đăng. CTR và % xem TB lấy từ `videoStats()` của chính kênh (snapshot cron) trước,
 * vidIQ (chỉ phủ kênh "main" đã dừng) dự phòng; giữ chân phút 2/phút 5 luôn từ snapshot — không gọi YouTube lúc mở trang.
 */
function publicationInsight(videoId: string, insights: VideoInsightsSnapshot, vidiqVideos: Awaited<ReturnType<typeof readVidiqStats>>["videos"]) {
  const synced = insights[videoId];
  const vidiq = vidiqVideos[videoId];

  return {
    ctr: preferKnown(synced?.ctr, vidiq?.ctr),
    avgViewPct: preferKnown(synced?.avgViewPct, vidiq?.avgViewPct),
    min2: synced?.min2 ?? null,
    min5: synced?.min5 ?? null,
  };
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


  const publicationsOf = (episode: (typeof episodes)[number]) => {
    const formats = [["Video dài", episode.long ?? youtubeIdFromUrl(episode.url)], ...companionUploads(episode.meta, episode.short).map(clip => [`Short ${clip.index + 1}`, clip.id] as const)] as const;
    return formats.flatMap(([format, id]) => id ? [{
      id, episodeId: episode.id, project: episode.project, title: episode.title, channel: episode.channel, duration: format === "Video dài" ? episode.duration : null,
      publishAt: episode.publishAt?.toISOString() ?? null, format, initial: stats.videos[id] ?? null,
      insight: publicationInsight(id, insights, vidiq.videos),
    }] : []);
  };
  const episodePublications = episodes.flatMap(publicationsOf);
  const publications = dedupePublicationsByVideoId(episodePublications);
  const query = await searchParams;
  const reels = episodes.flatMap(episode => episode.channel === "lich-su" ? (episode.meta?.companionShort?.clips ?? []).flatMap(clip =>
    clip.facebookReel?.id ? [{ id: clip.facebookReel.id, title: clip.title, episodeId: episode.id }] : []) : []);
  const selectedReel = reels.find(reel => reel.id === query?.reel);
  const selectedId = query?.video;
  const selected = publications.find(publication => publication.id === selectedId);
  if (selected) return <>
    <PageHeader title="Chi tiết bản đăng" backHref="/studio/analytics" />
    <Suspense key={selected.id} fallback={<p role="status" className="glass rounded-2xl p-4 text-base text-muted">Đang tải báo cáo của bản đăng…</p>}>
      <PublicationInsights publication={selected} range={query?.range} />
    </Suspense>
  </>;
  const shorts = publications.filter(item => item.format.startsWith("Short")).length;
  return <>
    <ListHeader />
    <ChannelOverview publications={publications} />
    <Section title="Video đã đăng" aside={<span className="text-sm text-muted">{publications.length} bản · {shorts} Short</span>}>
      {publications.length
        ? <PublicationAnalytics publications={publications} />
        : <p className="text-base text-muted">Chưa có bản đăng YouTube. Khi video đầu tiên được đăng, số liệu sẽ hiện ở đây.</p>}
    </Section>
    <details className="glass rounded-2xl p-4">
      <summary className="flex min-h-11 cursor-pointer items-center text-xl font-bold">Kênh YouTube đã kết nối</summary>
      <div id="youtube-channels" className="mt-2 scroll-mt-20">
        <Suspense fallback={<p role="status" className="text-base text-muted">Đang đọc kênh…</p>}>
          <YoutubeChannels />
        </Suspense>
      </div>
    </details>
    {channel !== "chuyen-doi" && <details className="glass rounded-2xl p-4">
      <summary className="flex min-h-11 cursor-pointer items-center text-xl font-bold">Facebook Reels ({reels.length})</summary>
      <div className="mt-2 space-y-1 text-base">
        {reels.length === 0 && <p className="text-muted">Chưa ghi nhận Reel của kênh lịch sử trong các tập đang thống kê.</p>}
        {reels.map(reel => <div key={reel.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border py-2">
          <a className="min-w-0 flex-1 truncate hover:underline" href={`/videos/${reel.episodeId}`}>#{reel.episodeId} · {reel.title}</a>
          <a className="text-sm text-gold hover:underline" href={`https://www.facebook.com/reel/${encodeURIComponent(reel.id)}`}>Mở Reel</a>
          <a className="text-sm text-gold hover:underline" href={`?reel=${encodeURIComponent(reel.id)}#reel-plays`}>Xem lượt phát</a>
        </div>)}
        {selectedReel && <Suspense fallback={<p>Đang đọc số liệu Meta…</p>}><ReelPlays id={selectedReel.id} title={selectedReel.title} /></Suspense>}
      </div>
    </details>}
  </>;
}

type Publication = { id: string; episodeId: number; title: string; format: string; publishAt: string | null; initial: { views: number } | null };

/**
 * Tổng quan kênh kiểu YouTube Studio: tổng lượt xem (số liệu đã đồng bộ, không gọi thêm API),
 * video đang kéo kênh lên (nhiều view nhất) và video yếu nhất trong cùng tập dữ liệu — để chủ kênh
 * biết ngay hiệu suất chung trước khi vào xem từng video. Quy tắc chọn (loại Short, "yếu nhất" bỏ qua
 * video mới đăng) dùng CHUNG với trang chủ — xem `src/lib/video-highlights.ts`.
 */
function ChannelOverview({ publications }: { publications: Publication[] }) {
  const measured = publications.flatMap((p) => (p.initial ? [{ ...p, views: p.initial.views, isShort: p.format !== "Video dài" }] : []));
  if (!measured.length) return null;
  const totalViews = measured.reduce((sum, p) => sum + p.views, 0);
  const now = new Date().getTime();
  const best = pickBestVideo(measured);
  const worst = pickWorstVideo(measured, now);
  return (
    <section aria-label="Tổng quan kênh" className="space-y-3">
      <div className="glass rounded-2xl p-4">
        <p className="text-base text-muted">Tổng lượt xem</p>
        <p className="tabular text-5xl font-extrabold">{totalViews.toLocaleString("vi-VN")}</p>
        <p className="mt-1 text-base text-muted">{measured.length} bản đăng có số liệu, trong 50 tập gần nhất</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {best && (
          <a href={`?video=${encodeURIComponent(best.id)}`} className="lift glass block space-y-1 rounded-2xl p-4">
            <span className="chip chip-ok !text-sm">Kéo kênh lên nhiều nhất</span>
            <p className="line-clamp-2 text-base font-semibold leading-snug">{best.title}</p>
            <p className="tabular text-xl font-bold text-accent-2">{best.views.toLocaleString("vi-VN")} lượt xem</p>
          </a>
        )}
        {worst && (
          <a href={`?video=${encodeURIComponent(worst.id)}`} className="lift glass block space-y-1 rounded-2xl p-4">
            <span className="chip chip-warn !text-sm">Yếu nhất, nên xem lại</span>
            <p className="line-clamp-2 text-base font-semibold leading-snug">{worst.title}</p>
            <p className="tabular text-xl font-bold text-danger">{worst.views.toLocaleString("vi-VN")} lượt xem</p>
          </a>
        )}
      </div>
    </section>
  );
}

async function ReelPlays({ id, title }: { id: string; title: string }) {
  const plays = await readHistoryReelPlays(id).catch(() => null);
  return <p id="reel-plays" className="pt-2">{title} · {plays === null ? "Chưa đọc được lượt phát từ Meta" : `${plays.toLocaleString("vi-VN")} lượt phát trên Facebook`}</p>;
}
