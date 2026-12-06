import { AlertCircle, ArrowRight, CircleAlert, Clapperboard, ClipboardCheck, Clock3, Loader2, Smartphone } from "lucide-react";
import Link from "next/link";
import { assetUrl } from "@/lib/asset-url";
import { channelName } from "@/lib/channel-filter";
import { YtStats } from "@/components/yt-stats";
import { shortReason } from "./video-error";
import type { VideoCard } from "@/lib/studio";
import type { YtStatsMap } from "@/lib/live/types";

/** Nhãn + màu chip theo đúng trạng thái render đang thấy — tách khỏi `status` DB để không lộ giá trị nội bộ ra UI. */
const STAGE: Record<VideoCard["status"], { label: string; chip: string }> = {
  queued: { label: "Chờ render", chip: "chip-idle" },
  rendering: { label: "Đang dựng", chip: "chip-run" },
  ready: { label: "Chờ đăng", chip: "chip-warn" },
  failed: { label: "Lỗi render", chip: "chip-bad" },
  published: { label: "Đã đăng", chip: "chip-ok" },
  awaiting_approval: { label: "Chờ duyệt", chip: "chip-warn" },
  held: { label: "Đang giữ lại", chip: "chip-warn" },
};

/** Nút hành động DUY NHẤT của dòng — luôn trỏ tới nơi đã có sẵn thao tác đó, không viết thao tác mới. */
function RowAction({ video }: { video: VideoCard }) {
  if (video.status === "awaiting_approval" || video.status === "held")
    return <Link href="/studio/approvals" className="btn-primary inline-flex shrink-0 items-center gap-1.5 !px-3 !py-1.5 text-xs">
      <ClipboardCheck size={13} aria-hidden="true" /> Duyệt
    </Link>;
  if (video.status === "failed" || video.uploadStatus === "failed")
    return <Link href={`/videos/${video.id}`} className="btn-secondary inline-flex shrink-0 items-center gap-1.5 !border-danger/40 !px-3 !py-1.5 text-xs !text-danger">
      <AlertCircle size={13} aria-hidden="true" /> Xem & sửa
    </Link>;
  return <Link href={`/videos/${video.id}`} className="btn-secondary inline-flex shrink-0 items-center gap-1.5 !px-3 !py-1.5 text-xs">
    Mở <ArrowRight size={13} aria-hidden="true" />
  </Link>;
}

function Reason({ video }: { video: VideoCard }) {
  if (video.status === "rendering" && video.live)
    return <p className="flex items-center gap-1.5 text-xs text-accent-2"><Loader2 size={12} className="shrink-0 animate-spin" aria-hidden="true" /> {video.live}</p>;
  const failed = video.status === "failed" || video.uploadStatus === "failed";
  if (failed && video.error) return (
    <p className="flex items-center gap-1.5 truncate text-xs text-danger" title={video.error}>
      <CircleAlert size={12} className="shrink-0" aria-hidden="true" /> <span className="truncate">{shortReason(video.error)}</span>
    </p>
  );
  if (video.status === "ready" && video.publishAt) return <p className="flex items-center gap-1.5 text-xs text-gold"><Clock3 size={12} aria-hidden="true" /> Chờ đăng {new Date(video.publishAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>;
  return null;
}

/** Tên hiện trên dòng: Short dùng tên riêng, chương/tập/bản gộp dùng số chương hoặc số tập. */
function titleOf(video: VideoCard): string {
  if (video.shortClip) return video.shortClip.title;
  if (!video.compilation) return `Chương ${video.chapterNo}: ${video.chapterTitle}`;
  if (video.compilation.episodeNo) return `Tập ${video.compilation.episodeNo}`;
  return `Bản gộp chương ${video.compilation.from}–${video.compilation.to}`;
}

/** Một dòng của danh sách video: tên, kênh, công đoạn + lý do (nếu kẹt/lỗi), số liệu YouTube (nếu đã đăng) và một nút hành động. */
export function VideoRow({ video, snapshot }: { video: VideoCard; snapshot: YtStatsMap }) {
  const stage = STAGE[video.status];
  const preview = video.ytThumb ?? (video.hasThumb ? assetUrl(video.id, video.thumbFile, video.thumbVersion) : null);
  const title = titleOf(video);
  const TypeIcon = video.shortClip ? Smartphone : Clapperboard;
  return (
    <li className="flex flex-wrap items-center gap-3 px-3 py-3 sm:px-4">
      <div className="grid h-11 w-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-surface-2 text-muted">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- ảnh YouTube hoặc GitHub Release qua redirect, giống các thẻ khác trong app
          <img src={preview} alt="" width={160} height={90} loading="lazy" decoding="async" className="size-full object-cover" />
        ) : <TypeIcon className="size-4" aria-hidden="true" />}
      </div>
      <div className="min-w-0 flex-1 basis-56">
        <Link href={`/videos/${video.id}`} className="block truncate text-sm font-semibold hover:underline">{title}</Link>
        <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted">
          <span className="truncate">{video.seriesTitle}</span> · <span className="shrink-0">{channelName(video.channel)}</span>
        </p>
      </div>
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className={`chip ${stage.chip}`}>{stage.label}</span>
          {video.status === "rendering" && video.pct != null && <span className="tabular text-xs text-muted">{Math.round(video.pct * 100)}%</span>}
        </div>
        <Reason video={video} />
        {(video.youtubeVideoId || video.youtubeShortId) && (
          <YtStats longId={video.youtubeVideoId} shortId={video.youtubeShortId} initial={{ long: video.youtubeVideoId ? snapshot[video.youtubeVideoId] : undefined, short: video.youtubeShortId ? snapshot[video.youtubeShortId] : undefined }} />
        )}
      </div>
      <RowAction video={video} />
    </li>
  );
}
