import type { Metadata } from "next";
import { connection } from "next/server";
import { channelName } from "@/lib/channel-filter";
import { isPlayableMusicUrl, MUSIC_MOODS, MUSIC_TRACK_CAPS, readMusicLibrary, readMusicGeneration, type MusicTrack } from "@/lib/music-library";
import { DecideForm } from "./decide-form";

export const metadata: Metadata = { title: "Nhạc AI" };

const EMPTY_PENDING_TEXT = "Chưa có bài nào chờ duyệt — nhạc được sinh tự động mỗi ngày";
const MOOD_LABELS: Record<string, string> = {
  calm: "Êm dịu", tension: "Căng thẳng", elegy: "Bi thương", hope: "Hy vọng", march: "Hành quân", battle: "Giao tranh",
};
const TILE = "rounded-lg border border-white/10 bg-black/25 p-3";

type ChannelLibrary = { channel: string; tracks: MusicTrack[] };

type PlayerProps = { track: MusicTrack; label: string };

function TrackPlayer({ track, label }: PlayerProps) {
  return (
    <div className="space-y-1.5">
      {isPlayableMusicUrl(track.url)
        ? <audio controls preload="none" src={track.url} aria-label={label} className="w-full" />
        : <p className="text-sm text-amber-300">Không nghe thử được — đường dẫn bài nhạc không hợp lệ.</p>}
      <p className="text-xs text-muted">{track.engine ?? "kaggle"} · {Math.round(track.durationSec)} giây · {track.lufs.toFixed(1)} LUFS</p>
    </div>
  );
}

type TrackListProps = { channel: string; mood: string; tracks: MusicTrack[]; mode: "pending" | "approved" };

function TrackList({ channel, mood, tracks, mode }: TrackListProps) {
  return (
    <ul className="space-y-3">
      {tracks.map((track, index) => (
        <li key={track.id} className="space-y-2">
          <TrackPlayer track={track} label={`${channelName(channel)} · ${MOOD_LABELS[mood] ?? mood} · bài ${index + 1}`} />
          <DecideForm channel={channel} id={track.id} mode={mode} />
        </li>
      ))}
    </ul>
  );
}

function MoodSection({ channel, mood, tracks }: { channel: string; mood: string; tracks: MusicTrack[] }) {
  const approved = tracks.filter((track) => track.status === "approved");
  const pending = tracks.filter((track) => track.status === "pending");
  return (
    <section className={`${TILE} space-y-3`} aria-label={MOOD_LABELS[mood] ?? mood}>
      <h3 className="flex flex-wrap items-baseline justify-between gap-2 text-sm font-medium">
        <span>{MOOD_LABELS[mood] ?? mood}</span>
        <span className="text-xs text-muted">{approved.length}/{MUSIC_TRACK_CAPS.approved} đã duyệt</span>
      </h3>
      {pending.length > 0 && <TrackList channel={channel} mood={mood} tracks={pending} mode="pending" />}
      {approved.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted">Đã duyệt ({approved.length})</summary>
          <div className="mt-2"><TrackList channel={channel} mood={mood} tracks={approved} mode="approved" /></div>
        </details>
      )}
    </section>
  );
}

function ChannelSection({ channel, tracks }: ChannelLibrary) {
  return (
    <section className="space-y-3" aria-label={channelName(channel)}>
      <h2 className="text-base font-semibold">{channelName(channel)}</h2>
      <div className="grid gap-3 md:grid-cols-2">
        {MUSIC_MOODS[channel].map((mood) => (
          <MoodSection key={mood} channel={channel} mood={mood} tracks={tracks.filter((track) => track.mood === mood)} />
        ))}
      </div>
    </section>
  );
}

/** Chủ kênh nghe duyệt nhạc AI một lần cho mỗi mood; bài đã duyệt vào thư viện dùng lại cho mọi video. */
export default async function MusicLibraryPage() {
  // cacheComponents prerender mọi route lúc build: phải dừng prerender trước khi đọc DB, không thì `next build` chạy truy vấn
  // (và chết khi thiếu DATABASE_URL). Suspense do studio/loading.tsx bao sẵn — cùng lối studio/lessons/page.tsx.
  await connection();
  const libraries: ChannelLibrary[] = await Promise.all(
    Object.keys(MUSIC_MOODS).map(async (channel) => ({ channel, tracks: await readMusicLibrary(channel) })),
  );
  const generation = await readMusicGeneration().catch(() => null);
  const hasPending = libraries.some(({ tracks }) => tracks.some((track) => track.status === "pending"));
  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold">Nhạc AI</h1>
        <p className="text-sm text-muted">Nghe thử rồi duyệt hoặc bỏ qua. Mỗi mood cần {MUSIC_TRACK_CAPS.approved} bài đã duyệt; thiếu thì video dùng kho nhạc cũ.</p>
      </header>
      {generation && <p className="text-sm text-muted">Lượt sinh gần nhất: {[...generation.engines, ...(generation.libraryFallback ? ["library"] : [])].join(" · ")}</p>}
      {!hasPending && <p role="status" className="text-sm text-muted">{EMPTY_PENDING_TEXT}</p>}
      {libraries.map((library) => <ChannelSection key={library.channel} {...library} />)}
    </div>
  );
}
