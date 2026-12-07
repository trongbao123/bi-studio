import { AlertCircle, ArrowRight, CircleAlert, Clapperboard, ClipboardCheck, Clock3, Film, Grid2x2, Loader2, Smartphone } from "lucide-react";
import Link from "next/link";
import { assetUrl } from "@/lib/asset-url";
import { channelName } from "@/lib/channel-filter";
import { videoTitle } from "@/components/studio-cards";
import { YtStats } from "@/components/yt-stats";
import { shortReason } from "./video-error";
import type { VideoCard } from "@/lib/studio";
import type { YtStatsMap } from "@/lib/live/types";

const ACTION_ICON_SIZE = 13;
const REASON_ICON_SIZE = 12;
const THUMBNAIL_WIDTH = 160;
const THUMBNAIL_HEIGHT = 90;
const PERCENT_SCALE = 100;

/** Nhãn + màu chip theo đúng trạng thái render đang thấy — tách khỏi `status` DB để không lộ giá trị nội bộ ra UI. */
const STAGE: Record<VideoCard["status"], { label: string; chip: string }> = {
  queued: { label: "Chờ render", chip: "bg-white/5 text-muted" },
  rendering: { label: "Đang dựng", chip: "bg-cyan-500/15 text-cyan-300" },
  ready: { label: "Chờ đăng", chip: "bg-amber-500/15 text-amber-300" },
  failed: { label: "Lỗi render", chip: "bg-red-500/15 text-red-300" },
  published: { label: "Đã đăng", chip: "bg-emerald-500/10 text-emerald-300" },
  awaiting_approval: { label: "Chờ duyệt", chip: "bg-amber-500/15 text-amber-300" },
  held: { label: "Đang giữ lại", chip: "bg-amber-500/15 text-amber-300" },
};

/** Nút hành động DUY NHẤT của dòng — luôn trỏ tới nơi đã có sẵn thao tác đó, không viết thao tác mới. */
function RowAction({ video }: { video: VideoCard }) {
  if (video.status === "awaiting_approval" || video.status === "held")
    return <Link href="/videos?loc=review" className="btn-primary inline-flex shrink-0 items-center gap-1.5 !px-2.5 !py-1 text-xs">
      <ClipboardCheck size={ACTION_ICON_SIZE} aria-hidden="true" /> Duyệt
    </Link>;
  if (video.status === "failed" || video.uploadStatus === "failed")
    return <Link href={`/videos/${video.id}`} className="btn-secondary inline-flex shrink-0 items-center gap-1.5 !border-danger/40 !px-2.5 !py-1 text-xs !text-danger">
      <AlertCircle size={ACTION_ICON_SIZE} aria-hidden="true" /> Xem & sửa
    </Link>;
  return <Link href={`/videos/${video.id}`} className="btn-secondary inline-flex shrink-0 items-center gap-1.5 !px-2.5 !py-1 text-xs">
    Mở <ArrowRight size={ACTION_ICON_SIZE} aria-hidden="true" />
  </Link>;
}

function Reason({ video }: { video: VideoCard }) {
  if (video.status === "rendering" && video.live)
    return <span className="flex shrink-0 items-center gap-1 text-cyan-300"><Loader2 size={REASON_ICON_SIZE} className="shrink-0 animate-spin" aria-hidden="true" /> {video.live}</span>;
  const failed = video.status === "failed" || video.uploadStatus === "failed";
  if (failed && video.error) return (
    <span className="flex min-w-0 items-center gap-1 text-red-300" title={video.error}>
      <CircleAlert size={REASON_ICON_SIZE} className="shrink-0" aria-hidden="true" /> <span className="truncate">{shortReason(video.error)}</span>
    </span>
  );
  if (video.status === "ready" && video.publishAt) return <span className="flex shrink-0 items-center gap-1 text-amber-300"><Clock3 size={REASON_ICON_SIZE} aria-hidden="true" /> Chờ đăng {new Date(video.publishAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>;
  return null;
}

/** Một dòng của danh sách video: tên, kênh, công đoạn + lý do (nếu kẹt/lỗi), số liệu YouTube (nếu đã đăng) và một nút hành động. */
export function VideoRow({ video, snapshot }: { video: VideoCard; snapshot: YtStatsMap }) {
  const stage = STAGE[video.status];
  const preview = video.ytThumb ?? (video.hasThumb ? assetUrl(video.id, video.thumbFile, video.thumbVersion) : null);
  const title = videoTitle(video);
  const TypeIcon = video.shortClip ? Smartphone : Clapperboard;
  const channel = channelName(video.channel);
  const origin = channel === video.seriesTitle ? video.seriesTitle : `${video.seriesTitle} · ${channel}`;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 sm:px-4">
      <div className="grid h-10 w-16 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-surface-2 text-muted">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- ảnh YouTube hoặc GitHub Release qua redirect, giống các thẻ khác trong app
          <img src={preview} alt="" width={THUMBNAIL_WIDTH} height={THUMBNAIL_HEIGHT} loading="lazy" decoding="async" className="size-full object-cover" />
        ) : <TypeIcon className="size-4" aria-hidden="true" />}
      </div>
      <div className="min-w-0 flex-1 basis-40">
        <Link href={`/videos/${video.id}`} title={title} className="block truncate text-sm font-semibold hover:underline">{title}</Link>
        <div className="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-muted">
          <span className="truncate" title={origin}>{origin}</span>
          <Reason video={video} />
        </div>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-3">
        {(video.youtubeVideoId || video.youtubeShortId) && (
          <span className="hidden sm:inline">
            <YtStats longId={video.youtubeVideoId} shortId={video.youtubeShortId} initial={{ long: video.youtubeVideoId ? snapshot[video.youtubeVideoId] : undefined, short: video.youtubeShortId ? snapshot[video.youtubeShortId] : undefined }} />
          </span>
        )}
        <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${stage.chip}`}>
          {stage.label}{video.status === "rendering" && video.pct != null ? ` ${Math.round(video.pct * PERCENT_SCALE)}%` : ""}
        </span>
        <RowAction video={video} />
        <span className="hidden items-center gap-0.5 sm:flex">
          <Link href={`/studio/pipeline/${video.id}`} title="Ma trận phân cảnh" aria-label="Ma trận phân cảnh" className="icon-btn !size-8 text-muted hover:text-foreground"><Grid2x2 size={ACTION_ICON_SIZE + 2} aria-hidden="true" /></Link>
          <Link href={`/studio/edit/${video.id}`} title="Dựng phim" aria-label="Dựng phim" className="icon-btn !size-8 text-muted hover:text-foreground"><Film size={ACTION_ICON_SIZE + 2} aria-hidden="true" /></Link>
        </span>
      </div>
    </li>
  );
}
