import Link from "next/link";
import { and, desc, eq, isNotNull, or } from "drizzle-orm";
import { connection } from "next/server";
import { Suspense } from "react";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { channelOptions, viewChannel, visibleChannelFilter } from "@/lib/channel-filter";
import { readStatsSnapshot } from "@/lib/youtube-stats";
import { needsReconnect } from "@/lib/youtube";
import { youtubeIdFromUrl } from "@/lib/youtube-sync";

const RECENT_EPISODE_LIMIT = 50;

/** Đối chiếu từng bản đăng với số liệu đã đồng bộ theo YouTube ID. */
export default function StudioAnalyticsPage() {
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
        <PublishedEpisodeAnalytics />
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

async function PublishedEpisodeAnalytics() {
  await connection();
  const channel = await viewChannel();
  const [stats, episodes] = await Promise.all([
    readStatsSnapshot(),
    db().select({
      id: videos.id, title: chapters.title, project: series.title, long: videos.youtubeVideoId,
      short: videos.youtubeShortId, url: videos.youtubeUrl,
    }).from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .innerJoin(series, eq(series.id, chapters.seriesId))
      .where(and(visibleChannelFilter(channel), or(isNotNull(videos.youtubeVideoId), isNotNull(videos.youtubeShortId), isNotNull(videos.youtubeUrl))))
      .orderBy(desc(videos.id)).limit(RECENT_EPISODE_LIMIT),
  ]);
  if (!episodes.length) return <p>Chưa có tập nào có liên kết YouTube.</p>;

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left text-sm">
        <thead className="bg-white/5 text-muted"><tr>{["Dự án / tập", "Định dạng", "Lượt xem", "Đồng bộ"].map((label) => <th key={label} className="p-3">{label}</th>)}</tr></thead>
        <tbody>{episodes.flatMap((episode) => {
          const publications = [["Video dài", episode.long ?? youtubeIdFromUrl(episode.url)], ["Short", episode.short]] as const;
          return publications.map(([format, id]) => {
            if (!id) return null;
            const sample = stats.videos[id];
            return (
              <tr key={episode.id + format} className="border-t border-border">
                <td className="p-3"><small className="block text-muted">{episode.project}</small><Link href={`/videos/${episode.id}`} className="hover:underline">{episode.title}</Link></td>
                <td className="p-3">{format}</td><td className="p-3 tabular-nums">{sample?.views.toLocaleString("vi-VN") ?? "Chưa đo"}</td>
                <td className="p-3">{sample ? new Date(sample.at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "—"}</td>
              </tr>
            );
          });
        })}</tbody>
      </table>
    </div>
  );
}
