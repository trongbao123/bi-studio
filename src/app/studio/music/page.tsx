import type { Metadata } from "next";
import { CheckCircle2 } from "lucide-react";
import { connection } from "next/server";
import { Chip } from "@/components/ui/chip";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { channelName } from "@/lib/channel-filter";
import { isPlayableMusicUrl, MUSIC_MOODS, MUSIC_TRACK_CAPS, readMusicLibrary, readMusicGeneration, type MusicTrack } from "@/lib/music-library";
import { DecideForm } from "./decide-form";

export const metadata: Metadata = { title: "Nhạc AI" };

const EMPTY_PENDING_TEXT = "Chưa có bài nào chờ duyệt — nhạc được sinh tự động mỗi ngày";
const MOOD_LABELS: Record<string, string> = {
  calm: "Êm dịu", tension: "Căng thẳng", elegy: "Bi thương", hope: "Hy vọng", march: "Hành quân", battle: "Giao tranh",
};
const OK_ICON_SIZE = 24;
const TILE = "rounded-xl border border-border bg-white/[.03] p-3";

type ChannelLibrary = { channel: string; tracks: MusicTrack[] };

function moodLabel(mood: string): string {
  return MOOD_LABELS[mood] ?? mood;
}

function TrackPlayer({ track, label }: { track: MusicTrack; label: string }) {
  return (
    <div className="space-y-1.5">
      {isPlayableMusicUrl(track.url)
        ? <audio controls preload="none" src={track.url} aria-label={label} className="h-12 w-full" />
        : <p className="text-base text-amber-300">Không nghe thử được — đường dẫn bài nhạc không hợp lệ.</p>}
      <p className="text-sm text-muted">Nguồn {track.engine ?? "kaggle"} · {Math.round(track.durationSec)} giây · {track.lufs.toFixed(1)} LUFS</p>
    </div>
  );
}

/** Một bài: trình nghe + nút quyết định, đủ to để bấm bằng ngón tay. */
function TrackCard({ channel, mood, track, index, mode }: { channel: string; mood: string; track: MusicTrack; index: number; mode: "pending" | "approved" }) {
  const label = `${channelName(channel)} · ${moodLabel(mood)} · bài ${index + 1}`;
  return (
    <li className={`${TILE} space-y-3`}>
      {mode === "pending" && <p className="flex flex-wrap items-center gap-2 text-base font-semibold">{channelName(channel)} <Chip tone="warn">{moodLabel(mood)}</Chip></p>}
      <TrackPlayer track={track} label={label} />
      <DecideForm channel={channel} id={track.id} mode={mode} />
    </li>
  );
}

/** Các bài chờ duyệt của mọi kênh gom lên đầu trang — việc chủ kênh cần làm nhất. */
function PendingSection({ libraries }: { libraries: ChannelLibrary[] }) {
  const groups = libraries.flatMap(({ channel, tracks }) =>
    MUSIC_MOODS[channel].map((mood) => ({ channel, mood, pending: tracks.filter((track) => track.mood === mood && track.status === "pending") })),
  ).filter((group) => group.pending.length > 0);
  const total = groups.reduce((sum, group) => sum + group.pending.length, 0);
  if (!total) {
    return (
      <section aria-label="Chờ duyệt" className="glass flex items-center gap-3 rounded-2xl p-4">
        <CheckCircle2 size={OK_ICON_SIZE} className="shrink-0 text-ok" aria-hidden="true" />
        <p role="status" className="text-base font-medium">{EMPTY_PENDING_TEXT}</p>
      </section>
    );
  }
  return (
    <section aria-label="Chờ duyệt" className="space-y-3 rounded-2xl border border-amber-400/35 bg-amber-400/[.05] p-3 sm:p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Chờ bạn nghe và duyệt</h2>
        <Chip tone="warn">{total} bài</Chip>
      </div>
      <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
        {groups.flatMap(({ channel, mood, pending }) => pending.map((track, index) => (
          <TrackCard key={`${channel}-${track.id}`} channel={channel} mood={mood} track={track} index={index} mode="pending" />
        )))}
      </ul>
    </section>
  );
}

function MoodRow({ channel, mood, tracks }: { channel: string; mood: string; tracks: MusicTrack[] }) {
  const approved = tracks.filter((track) => track.status === "approved");
  const enough = approved.length >= MUSIC_TRACK_CAPS.approved;
  return (
    <li className={TILE}>
      <details>
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-base [&::-webkit-details-marker]:hidden">
          <span className="font-semibold">{moodLabel(mood)}</span>
          <Chip tone={enough ? "ok" : "idle"}>{approved.length}/{MUSIC_TRACK_CAPS.approved} đã duyệt</Chip>
        </summary>
        {approved.length > 0
          ? <ul className="mt-2 space-y-3">{approved.map((track, index) => <TrackCard key={track.id} channel={channel} mood={mood} track={track} index={index} mode="approved" />)}</ul>
          : <p className="mt-2 text-base text-muted">Chưa có bài đã duyệt — video dùng kho nhạc cũ.</p>}
      </details>
    </li>
  );
}

function ChannelLibrarySection({ channel, tracks }: ChannelLibrary) {
  return (
    <Section title={channelName(channel)}>
      <ul className="grid gap-2 md:grid-cols-2">
        {MUSIC_MOODS[channel].map((mood) => <MoodRow key={mood} channel={channel} mood={mood} tracks={tracks.filter((track) => track.mood === mood)} />)}
      </ul>
    </Section>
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
  return (
    <div className="page-wrap space-y-4">
      <PageHeader title="Nhạc AI" backHref="/studio" />
      <p className="text-base text-muted">Nghe thử rồi duyệt hoặc bỏ qua. Mỗi mood cần {MUSIC_TRACK_CAPS.approved} bài đã duyệt; thiếu thì video dùng kho nhạc cũ.</p>
      <PendingSection libraries={libraries} />
      {generation && <p className="text-base text-muted">Lượt sinh gần nhất: {[...generation.engines, ...(generation.libraryFallback ? ["library"] : [])].join(" · ")}</p>}
      {libraries.map((library) => <ChannelLibrarySection key={library.channel} {...library} />)}
    </div>
  );
}
