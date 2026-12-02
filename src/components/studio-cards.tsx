import { assetUrl } from "@/lib/asset-url";
import { BookOpen, ChevronRight, CircleAlert, Clapperboard, Clock3, Film, Loader2, Radio, Smartphone, Upload } from "lucide-react";
import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { BrandIcon } from "@/components/brand-icons";
import { YtStats } from "@/components/yt-stats";
import { formatSlot, STATUS_LABEL } from "@/lib/flow/model";
import type { YtStatsMap } from "@/lib/live/types";
import type { SeriesCard, VideoCard } from "@/lib/studio";

/**
 * Bìa truyện kiểu bìa sách: ảnh thumbnail video mới nhất làm nền, tên truyện serif đè dưới,
 * thanh tiến độ duyệt chương. Chưa có video thì dùng nền mực với con dấu.
 */
export function SeriesCover({ s, index = 0 }: { s: SeriesCard; index?: number }) {
  const pct = s.total ? s.approved / s.total : 0;
  return (
    <div className="reveal" style={{ "--i": index } as React.CSSProperties}>
      <Link
        href={`/series/${s.id}`}
        className="lift group relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-2xl border border-border bg-surface-3 focus-visible:outline-offset-4"
      >
        {s.coverVideoId ? (
          // eslint-disable-next-line @next/next/no-img-element -- ảnh từ GitHub Release qua redirect
          <img
            src={assetUrl(s.coverVideoId, "thumbnail.jpg", s.coverVersion)}
            alt=""
            width={640}
            height={800}
            loading="lazy"
            decoding="async"
            sizes="(min-width:1280px) 20vw, (min-width:768px) 33vw, 50vw"
            className="parallax absolute inset-x-0 top-0 h-[128%] w-full object-cover object-top"
          />
        ) : (
          <span aria-hidden className="absolute inset-0 grid place-items-center opacity-30">
            <BrandMark size={120} />
          </span>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#06070b] from-30% via-[#06070b]/75 via-55% to-transparent" />
        {s.autopilot && (
          <span className="absolute right-3 top-3 flex items-center gap-1.5 rounded-full border border-jade/30 bg-black/55 px-2.5 py-1 text-[11px] font-medium text-jade">
            <Radio size={12} /> Tự viết
          </span>
        )}
        <div className="relative space-y-3 p-5">
          <p className="text-xs text-muted">{s.genre}</p>
          <h3 className="font-serif text-lg sm:text-xl font-extrabold leading-snug text-foreground [text-wrap:balance]">{s.title}</h3>
          <div>
            <div className="h-1 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-r from-accent to-accent-2" style={{ width: `${Math.round(pct * 100)}%` }} />
            </div>
            <p className="tabular mt-2 flex justify-between text-xs text-muted">
              <span>
                {s.approved}/{s.total} chương đã duyệt
              </span>
              {s.pending > 0 && <span className="font-medium text-gold">{s.pending} chờ duyệt</span>}
            </p>
          </div>
        </div>
      </Link>
    </div>
  );
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

/** Trạng thái thẻ video bằng lời + icon, đặt dưới ảnh để không đè chữ trên thumbnail. */
function VideoState({ v }: { v: VideoCard }) {
  if (v.status === "rendering")
    return (
      <span className="flex items-center gap-1.5 text-accent-2">
        <Loader2 size={13} className="animate-spin" /> {v.live ?? "Đang render"}
      </span>
    );
  if (v.uploadStatus === "uploading")
    return (
      <span className="flex items-center gap-1.5 text-accent-2">
        <Upload size={13} /> Đang upload YouTube
      </span>
    );
  if (v.status === "failed" || v.uploadStatus === "failed")
    return (
      <span className="flex min-w-0 items-center gap-1.5 text-danger">
        <CircleAlert size={13} className="shrink-0" /> <span className="truncate">{v.status === "failed" ? "Render lỗi" : "Upload YouTube lỗi"}</span>
      </span>
    );
  if (v.uploadStatus === "scheduled" && v.publishAt)
    return (
      <span className="flex items-center gap-1.5 text-jade">
        {/* YouTube báo đã public (đồng bộ về — kể cả bấm công khai sớm) thì là đã đăng, giờ là giờ đăng thật. */}
        <BrandIcon id="youtube" size={13} /> {v.ytPrivacy === "public" ? "Đã đăng" : "Lên lịch"} {formatSlot(v.publishAt)}
      </span>
    );
  if (v.status === "ready")
    return (
      <span className="flex items-center gap-1.5 text-gold">
        <Clock3 size={13} /> {v.publishAt ? `Chờ đăng ${formatSlot(v.publishAt)}` : "Chờ đăng"}
      </span>
    );
  return <span className="text-muted">{STATUS_LABEL[v.status][0]}</span>;
}

/** Chip trạng thái phát sáng đặt trên ảnh bìa — màu theo nghĩa và luôn kèm chữ. */
function StatusChip({ v }: { v: VideoCard }) {
  if (v.status === "rendering" || v.uploadStatus === "uploading")
    return (
      <span className="chip chip-run">
        <Loader2 size={12} className="animate-spin" /> {v.uploadStatus === "uploading" ? "Đang upload" : "Đang dựng"}
      </span>
    );
  if (v.status === "failed" || v.uploadStatus === "failed")
    return (
      <span className="chip chip-bad">
        <CircleAlert size={12} /> Lỗi
      </span>
    );
  if (v.status === "published" || (v.uploadStatus === "scheduled" && v.ytPrivacy === "public"))
    return <span className="chip chip-ok">Đã đăng</span>;
  if (v.uploadStatus === "scheduled") return <span className="chip chip-ok">Đã lên lịch</span>;
  if (v.status === "ready") return <span className="chip chip-warn">Chờ đăng</span>;
  return <span className="chip chip-idle">{STATUS_LABEL[v.status][0]}</span>;
}

/** `snapshot`: số liệu YouTube đã lưu, để thẻ có số ngay trước khi luồng realtime nối xong. */
export function VideoTile({ v, snapshot, index = 0 }: { v: VideoCard; snapshot?: YtStatsMap; index?: number }) {
  const title = videoTitle(v);
  return (
    <Link href={`/videos/${v.id}`} style={{ "--i": index, contentVisibility: index < 6 ? "visible" : "auto", containIntrinsicSize: "auto 340px" } as React.CSSProperties} className="reveal group block h-full rounded-2xl focus-visible:outline-offset-4">
      <article className="lift glass flex h-full flex-col overflow-hidden rounded-2xl">
        <div className="relative aspect-video overflow-hidden bg-surface-3">
          {v.ytThumb || v.hasThumb ? (
            // eslint-disable-next-line @next/next/no-img-element -- ảnh YouTube (i.ytimg.com) hoặc GitHub Release qua redirect
            <img
              src={v.ytThumb ?? assetUrl(v.id, v.thumbFile, v.thumbVersion)}
              alt=""
              width={640}
              height={360}
              loading={index < 3 ? "eager" : "lazy"}
              decoding="async"
              sizes="(min-width:1536px) 25vw, (min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw"
              className="parallax h-full w-full object-cover"
            />
          ) : (
            <span className="absolute inset-0 grid place-items-center bg-gradient-to-br from-accent/20 to-accent-2/10 text-3xl font-extrabold tracking-tight text-white/25">
              {v.shortClip ? "Short" : v.compilation ? (v.compilation.episodeNo ? `Tập ${v.compilation.episodeNo}` : `Chương ${v.compilation.from}–${v.compilation.to}`) : `Chương ${v.chapterNo}`}
            </span>
          )}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 to-transparent" />
          <div className="absolute left-3 top-3 flex gap-1.5">
            <StatusChip v={v} />
          </div>
          {v.durationSec ? <span className="absolute bottom-2.5 right-2.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums">{clock(v.durationSec)}</span> : null}
          {v.pct != null && (
            <div className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
              <div className="h-full bg-accent-2 shadow-[0_0_10px_var(--accent-2)] transition-[width] duration-700" style={{ width: `${Math.round(v.pct * 100)}%` }} />
            </div>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1.5 p-4">
          <p className="flex items-center gap-2 truncate text-xs text-muted">
            <span className="truncate">{v.seriesTitle}</span>
            {v.compilation?.episodeNo ? <span className="shrink-0 rounded bg-gold/20 px-1.5 py-0.5 font-semibold text-gold">Tập</span> : null}
            {v.shortClip ? <span className="shrink-0 rounded bg-accent/25 px-1.5 py-0.5 font-semibold text-foreground">Short</span> : null}
            {v.shortClip?.score != null ? <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 tabular-nums">SEO {v.shortClip.score}</span> : null}
            {v.internal ? <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5">Chương (nội bộ)</span> : null}
          </p>
          <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug">{title}</h3>
          <div className="mt-auto pt-1 text-xs">
            <VideoState v={v} />
          </div>
          {(v.youtubeVideoId || v.youtubeShortId) && (
            <YtStats
              longId={v.youtubeVideoId}
              shortId={v.youtubeShortId}
              initial={{ long: v.youtubeVideoId ? snapshot?.[v.youtubeVideoId] : undefined, short: v.youtubeShortId ? snapshot?.[v.youtubeShortId] : undefined }}
            />
          )}
        </div>
      </article>
    </Link>
  );
}

function videoTitle(video: VideoCard): string {
  if (video.shortClip) return video.shortClip.title;
  if (!video.compilation) return `Chương ${video.chapterNo}: ${video.chapterTitle}`;
  const { from, to, episodeNo } = video.compilation;
  if (episodeNo) return `Tập ${episodeNo} (Chương ${from}–${to})`;
  return `Bản gộp chương ${from}–${to}`;
}

const LIBRARY_ROW = "group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 px-3 py-3 hover:bg-surface-2 focus-visible:outline-offset-[-2px] sm:gap-4 sm:px-4";
const LIBRARY_PREVIEW = "grid h-10 w-14 shrink-0 place-items-center overflow-hidden rounded border border-border bg-surface-2 text-muted sm:h-12 sm:w-20";
const LIBRARY_THUMBNAIL = { width: 160, height: 90 };
const LIBRARY_TAG = "rounded border border-border px-1.5 py-0.5 text-xs leading-tight";

/** Link to a story with the persisted chapter review counts and latest recorded cover. */
export function SeriesLibraryRow({ story }: { story: SeriesCard }) {
  return (
    <Link href={`/series/${story.id}`} className={LIBRARY_ROW}>
      <div className={LIBRARY_PREVIEW}>
        {story.coverVideoId ? (
          // eslint-disable-next-line @next/next/no-img-element -- GitHub Release thumbnails are served through an asset redirect.
          <img src={assetUrl(story.coverVideoId, "thumbnail.jpg", story.coverVersion)} alt="" {...LIBRARY_THUMBNAIL} loading="lazy" decoding="async" className="size-full object-cover" />
        ) : <BookOpen className="size-4" aria-hidden="true" />}
      </div>
      <div className="grid min-w-0 gap-x-6 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0">
          <h2 className="break-words text-sm font-semibold leading-snug">{story.title}</h2>
          <p className="mt-1 text-xs text-muted">{story.genre}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted">
          <span className="tabular-nums">{story.approved}/{story.total} chương đã duyệt</span>
          {story.pending > 0 && <span className={`${LIBRARY_TAG} text-gold`}>{story.pending} chờ duyệt</span>}
          {story.autopilot && <span className={`${LIBRARY_TAG} inline-flex items-center gap-1 text-jade`}><Radio className="size-3" aria-hidden="true" /> Tự viết</span>}
        </div>
      </div>
      <ChevronRight aria-hidden="true" className="size-4 text-muted group-hover:text-foreground" />
    </Link>
  );
}

const LIBRARY_VIDEO_TYPES = {
  short: { label: "Short", icon: Smartphone },
  episode: { label: "Tập", icon: Clapperboard },
  compilation: { label: "Bản gộp", icon: Clapperboard },
  internal: { label: "Chương nội bộ", icon: Film },
  chapter: { label: "Chương", icon: Film },
};

function videoType(video: VideoCard): keyof typeof LIBRARY_VIDEO_TYPES {
  if (video.shortClip) return "short";
  if (video.compilation?.episodeNo) return "episode";
  if (video.compilation) return "compilation";
  return video.internal ? "internal" : "chapter";
}

/** Link to an episode, chapter, or Short with recorded status and available YouTube statistics. */
export function VideoLibraryRow({ video, snapshot }: { video: VideoCard; snapshot: YtStatsMap }) {
  const preview = video.ytThumb ?? (video.hasThumb ? assetUrl(video.id, video.thumbFile, video.thumbVersion) : null);
  const { label: typeLabel, icon: PreviewIcon } = LIBRARY_VIDEO_TYPES[videoType(video)];
  const percent = video.status === "rendering" && video.pct !== null ? Math.round(video.pct * 100) : null;
  return (
    <Link href={`/videos/${video.id}`} className={LIBRARY_ROW}>
      <div className={LIBRARY_PREVIEW}>
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- YouTube and GitHub Release thumbnails keep their existing source.
          <img src={preview} alt="" {...LIBRARY_THUMBNAIL} loading="lazy" decoding="async" className="size-full object-cover" />
        ) : <PreviewIcon className="size-4" aria-hidden="true" />}
      </div>
      <div className="grid min-w-0 gap-x-5 gap-y-2 md:grid-cols-[minmax(0,1fr)_minmax(11rem,auto)] md:items-start">
        <div className="min-w-0">
          <h2 className="break-words text-sm font-semibold leading-snug">{videoTitle(video)}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted">
            <span>{video.seriesTitle}</span>
            <span className={LIBRARY_TAG}>{typeLabel}</span>
            {video.durationSec !== null && video.durationSec > 0 && <span className="tabular-nums">{clock(video.durationSec)}</span>}
            {video.shortClip?.score != null && <span className="tabular-nums">SEO {video.shortClip.score}</span>}
          </div>
        </div>
        <div className="space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <VideoState v={video} />
            {percent !== null && <span className="tabular-nums text-muted">{percent}%</span>}
          </div>
          {(video.youtubeVideoId || video.youtubeShortId) && (
            <YtStats longId={video.youtubeVideoId} shortId={video.youtubeShortId} initial={{
              long: video.youtubeVideoId ? snapshot[video.youtubeVideoId] : undefined,
              short: video.youtubeShortId ? snapshot[video.youtubeShortId] : undefined,
            }} />
          )}
        </div>
      </div>
      <ChevronRight aria-hidden="true" className="size-4 text-muted group-hover:text-foreground" />
    </Link>
  );
}
