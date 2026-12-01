import { assetUrl } from "@/lib/asset-url";
import { CircleAlert, Clock3, Loader2, Radio, Upload } from "lucide-react";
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
        className="tilt group relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-2xl border border-border bg-surface-3 focus-visible:outline-offset-4"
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
            className="absolute inset-x-0 top-0 h-[128%] w-full object-cover object-top transition-transform duration-700 group-hover:scale-[1.04]"
          />
        ) : (
          <span aria-hidden className="absolute inset-0 grid place-items-center opacity-30">
            <BrandMark size={120} />
          </span>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#06070b] from-30% via-[#06070b]/75 via-55% to-transparent" />
        {s.autopilot && (
          <span className="absolute right-3 top-3 flex items-center gap-1.5 rounded-full border border-jade/30 bg-black/55 px-2.5 py-1 text-[11px] font-medium text-jade backdrop-blur">
            <Radio size={12} /> Tự viết
          </span>
        )}
        <div className="relative space-y-3 p-5">
          <p className="text-xs text-muted">{s.genre}</p>
          <h3 className="font-serif text-xl font-extrabold leading-snug text-foreground [text-wrap:balance]">{s.title}</h3>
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

/** `snapshot`: số liệu YouTube đã lưu, để thẻ có số ngay trước khi luồng realtime nối xong. */
export function VideoTile({ v, snapshot, index = 0 }: { v: VideoCard; snapshot?: YtStatsMap; index?: number }) {
  return (
    <Link
      href={`/videos/${v.id}`}
      style={{ "--i": index, contentVisibility: "auto", containIntrinsicSize: "auto 300px" } as React.CSSProperties}
      className="reveal group block rounded-2xl focus-visible:outline-offset-4"
    >
      <div className="tilt relative aspect-video overflow-hidden rounded-xl border border-border bg-surface-3">
        {v.ytThumb || v.hasThumb ? (
          // eslint-disable-next-line @next/next/no-img-element -- ảnh YouTube (i.ytimg.com) hoặc GitHub Release qua redirect
          <img src={v.ytThumb ?? assetUrl(v.id, v.thumbFile, v.thumbVersion)} alt="" width={640} height={360} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
        ) : (
          <span className="absolute inset-0 grid place-items-center text-4xl font-extrabold tracking-tight text-white/15">{v.shortClip ? "Short" : v.compilation ? (v.compilation.episodeNo ? `Tập ${v.compilation.episodeNo}` : `Chương ${v.compilation.from}–${v.compilation.to}`) : `Chương ${v.chapterNo}`}</span>
        )}
        {v.durationSec ? <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-semibold">{clock(v.durationSec)}</span> : null}
        {v.pct != null && (
          <div className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
            <div className="h-full bg-accent-2 transition-[width] duration-700" style={{ width: `${Math.round(v.pct * 100)}%` }} />
          </div>
        )}
      </div>
      <div className="mt-3 space-y-1">
        <p className="flex items-center gap-2 truncate text-xs text-muted">
          <span className="truncate">{v.seriesTitle}</span>
          {v.compilation?.episodeNo ? <span className="shrink-0 rounded bg-gold/20 px-1.5 py-0.5 font-semibold text-gold">Tập</span> : null}
          {v.shortClip ? <span className="shrink-0 rounded bg-accent/25 px-1.5 py-0.5 font-semibold text-foreground">Short</span> : null}
          {v.shortClip?.score != null ? <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 tabular">SEO {v.shortClip.score}</span> : null}
          {v.internal ? <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5">Chương (nội bộ)</span> : null}
        </p>
        <p className="line-clamp-2 text-[15px] font-semibold leading-snug group-hover:text-white">
          {v.shortClip
            ? v.shortClip.title
            : v.compilation
            ? v.compilation.episodeNo
              ? `Tập ${v.compilation.episodeNo} (Chương ${v.compilation.from}–${v.compilation.to})`
              : `Bản gộp chương ${v.compilation.from}–${v.compilation.to}`
            : `Chương ${v.chapterNo}: ${v.chapterTitle}`}
        </p>
        <div className="text-xs">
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
    </Link>
  );
}
