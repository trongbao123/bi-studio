import { PublicationInsights } from "./publication-insights";
import { PublicationAnalytics } from "./publication-analytics";
import { and, desc, eq, isNotNull, or } from "drizzle-orm";
import { connection } from "next/server";
import { Suspense } from "react";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { channelOptions, viewChannel, visibleChannelFilter } from "@/lib/channel-filter";
import { readStatsSnapshot, RECENT_PUBLISHED_EPISODES_PER_CHANNEL } from "@/lib/youtube-stats";
import { needsReconnect } from "@/lib/youtube";
import { youtubeIdFromUrl } from "@/lib/youtube-sync";

type Query = Promise<{ video?: string | string[] }>;

export default function StudioAnalyticsPage({ searchParams }: { searchParams?: Query } = {}) {
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">YouTube Analytics</h1>
      <section id="youtube-channels" aria-labelledby="youtube-channels-title" className="scroll-mt-20 rounded-lg border border-border bg-surface-1 p-3">
        <h2 id="youtube-channels-title" className="mb-2 text-sm font-semibold">Kênh YouTube</h2>
        <Suspense fallback={<p role="status" className="text-sm text-muted">Đang đọc kênh…</p>}>
          <YoutubeChannels />
        </Suspense>
      </section>
      <p className="text-sm text-muted">Số lượt xem từ YouTube cho 50 tập đăng gần nhất. Mỗi định dạng có số liệu và thời điểm đồng bộ riêng.</p>
      <Suspense fallback={<p role="status" className="text-sm text-muted">Đang tải số liệu YouTube…</p>}>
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
        <li key={key} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span>{name}</span>
          {requiresConnection
            ? <a className="text-xs text-accent-2 hover:underline" href={`/api/youtube/connect?channel=${encodeURIComponent(key)}`}>Kết nối YouTube</a>
            : <a className="text-xs text-accent-2 hover:underline" href={`https://www.youtube.com/channel/${encodeURIComponent(youtubeId)}`}>Mở kênh</a>}
        </li>
      );
    })}
  </ul>;
}

async function PublishedEpisodeAnalytics({ searchParams }: { searchParams?: Query }) {
  await connection();
  const channel = await viewChannel();
  const [stats, episodes] = await Promise.all([
    readStatsSnapshot(),
    db().select({
      id: videos.id, title: chapters.title, project: series.title, long: videos.youtubeVideoId,
      short: videos.youtubeShortId, url: videos.youtubeUrl, channel: series.channel, duration: videos.durationSec,
    }).from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .innerJoin(series, eq(series.id, chapters.seriesId))
      .where(and(visibleChannelFilter(channel), or(isNotNull(videos.youtubeVideoId), isNotNull(videos.youtubeShortId), isNotNull(videos.youtubeUrl))))
      .orderBy(desc(videos.id)).limit(RECENT_PUBLISHED_EPISODES_PER_CHANNEL),
  ]);
  if (!episodes.length) return <p>Chưa có tập nào có liên kết YouTube.</p>;

  const publications = episodes.flatMap(episode => {
    const formats = [["Video dài", episode.long ?? youtubeIdFromUrl(episode.url)], ["Short", episode.short]] as const;
    return formats.flatMap(([format, id]) => id ? [{
      id, episodeId: episode.id, project: episode.project, title: episode.title, channel: episode.channel, duration: format === "Video dài" ? episode.duration : null, format, initial: stats.videos[id] ?? null,
    }] : []);
  });
  const selectedId = (await searchParams)?.video;
  const selected = publications.find(publication => publication.id === selectedId);
  return <div className="space-y-4">
    {selected && <Suspense key={selected.id} fallback={<p role="status">Đang tải báo cáo của bản đăng…</p>}>
      <PublicationInsights publication={selected} />
    </Suspense>}
    <PublicationAnalytics publications={publications} />
  </div>;
}
