import { CircleAlert, Clapperboard, Clock3, Loader2, Smartphone } from "lucide-react";
import Link from "next/link";
import { assetUrl } from "@/lib/asset-url";
import { channelName } from "@/lib/channel-filter";
import { videoTitle } from "@/components/studio-cards";
import { YtStats } from "@/components/yt-stats";
import { shortReason } from "./video-error";
import { RowCheck } from "./hub-client";
import { ScoreChip } from "./score-chips";
import { describePublishAt } from "@/lib/home-schedule";
import type { ReviewScores } from "@/lib/home-queries";
import type { VideoCard } from "@/lib/studio";
import type { YtStatsMap } from "@/lib/live/types";
import type { VideoInsight, VideoInsightsSnapshot } from "@/lib/video-insights-snapshot";
import { MetricTone } from "@/lib/studio/enums/MetricTone.enum";
import { TONE_COLOR } from "@/lib/studio/constants/metric-tone.constant";
import { ctrTone, percentText, retentionTone } from "@/lib/studio/metric-tone";
import { describeFootballDeadline, type FootballReview } from "@/lib/football/edition-review";

const REASON_ICON_SIZE = 12;
const CLOCK_ICON_SIZE = 14;
const THUMBNAIL_WIDTH = 160;
const THUMBNAIL_HEIGHT = 90;
const PERCENT_SCALE = 100;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;

/** Nhãn + màu chip theo đúng trạng thái render đang thấy — tách khỏi `status` DB để không lộ giá trị nội bộ ra UI. */
export const STAGE: Record<VideoCard["status"], { label: string; chip: string; bar: string }> = {
  queued: { label: "Chờ render", chip: "bg-white/5 text-muted", bar: "bg-zinc-500" },
  rendering: { label: "Đang dựng", chip: "bg-cyan-500/15 text-cyan-300", bar: "bg-cyan-400" },
  ready: { label: "Chờ đăng", chip: "bg-amber-500/15 text-amber-300", bar: "bg-amber-400" },
  failed: { label: "Lỗi render", chip: "bg-red-500/15 text-red-300", bar: "bg-red-400" },
  published: { label: "Đã đăng", chip: "bg-emerald-500/10 text-emerald-300", bar: "bg-emerald-400" },
  awaiting_approval: { label: "Chờ duyệt", chip: "bg-amber-500/15 text-amber-300", bar: "bg-amber-400" },
  held: { label: "Đang giữ lại", chip: "bg-amber-500/15 text-amber-300", bar: "bg-amber-400" },
};

/** Tiến độ cả vòng đời (0–1): render dùng % thật; trạng thái khác là mốc cố định để thanh so sánh được giữa các dòng. */
const STAGE_PROGRESS: Record<VideoCard["status"], number> = {
  queued: 0.05, rendering: 0.1, failed: 0.5, awaiting_approval: 0.8, held: 0.8, ready: 0.9, published: 1,
};

/** "1:32:05" / "16:04" từ số giây; null khi chưa có. */
export function formatDuration(sec: number | null) {
  if (!sec || sec <= 0) return null;
  const h = Math.floor(sec / SECONDS_PER_HOUR);
  const m = Math.floor((sec % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const s = Math.floor(sec % SECONDS_PER_MINUTE);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function progressOf(video: VideoCard) {
  if (video.status === "rendering" && video.pct != null) return Math.max(STAGE_PROGRESS.rendering, video.pct * STAGE_PROGRESS.ready);
  return STAGE_PROGRESS[video.status];
}

function Reason({ video }: { video: VideoCard }) {
  if (video.status === "rendering" && video.live)
    return <span className="flex min-w-0 items-center gap-1 text-cyan-300"><Loader2 size={REASON_ICON_SIZE} className="shrink-0 animate-spin" aria-hidden="true" /> <span className="truncate">{video.live}</span></span>;
  const failed = video.status === "failed" || video.uploadStatus === "failed";
  if (failed && video.error) return (
    <span className="flex min-w-0 items-center gap-1 text-red-300" title={video.error}>
      <CircleAlert size={REASON_ICON_SIZE} className="shrink-0" aria-hidden="true" /> <span className="truncate">{shortReason(video.error)}</span>
    </span>
  );
  if (video.status === "ready" && video.publishAt) return <span className="flex shrink-0 items-center gap-1 text-amber-300"><Clock3 size={REASON_ICON_SIZE} aria-hidden="true" /> {new Date(video.publishAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>;
  return null;
}

function Thumb({ video, className }: { video: VideoCard; className: string }) {
  const preview = video.ytThumb ?? (video.hasThumb ? assetUrl(video.id, video.thumbFile, video.thumbVersion) : null);
  const TypeIcon = video.shortClip ? Smartphone : Clapperboard;
  return (
    <div className={`relative grid shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-surface-2 text-muted ${className}`}>
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element -- ảnh YouTube hoặc GitHub Release qua redirect, giống các thẻ khác trong app
        <img src={preview} alt="" width={THUMBNAIL_WIDTH} height={THUMBNAIL_HEIGHT} loading="lazy" decoding="async" className="size-full object-cover" />
      ) : <TypeIcon className="size-4" aria-hidden="true" />}
      {formatDuration(video.durationSec) && (
        <span className="absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 text-xs tabular-nums text-white">{formatDuration(video.durationSec)}</span>
      )}
    </div>
  );
}

function ProgressBar({ video }: { video: VideoCard }) {
  const value = progressOf(video);
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[.06]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * PERCENT_SCALE)} aria-label="Tiến độ">
      <div className={`h-full rounded-full ${STAGE[video.status].bar}`} style={{ width: `${value * PERCENT_SCALE}%` }} />
    </div>
  );
}

function StageChip({ video, className }: { video: VideoCard; className: string }) {
  const stage = STAGE[video.status];
  return (
    <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-center text-sm font-medium lg:rounded lg:px-1.5 lg:text-xs ${stage.chip} ${className}`}>
      {stage.label}{video.status === "rendering" && video.pct != null ? ` ${Math.round(video.pct * PERCENT_SCALE)}%` : ""}
    </span>
  );
}

/**
 * Một ô số liệu phần trăm tô theo ngưỡng; thiếu số hiện dấu gạch.
 * @param props - giá trị, mức và nhãn
 * @returns ô số liệu
 */
function MetricCell({ value, tone, label }: { value: number | null; tone: MetricTone; label: string }) {
  const text = percentText(value);
  return <span className="hidden w-16 shrink-0 text-right text-sm tabular-nums lg:block" style={{ color: TONE_COLOR[tone] }} title={label}><span className="sr-only">{label} </span>{text}</span>;
}

/**
 * Hai cột CTR và giữ chân phút 2 của video đã đăng.
 * @param props - bản ghi insights, null khi chưa có
 * @returns hai ô
 */
function InsightCells({ insight }: { insight: VideoInsight | undefined }) {
  const ctr = insight?.ctr ?? null;
  const retention = insight?.min2 ?? null;

  return <><MetricCell value={ctr} tone={ctrTone(ctr)} label="CTR" /><MetricCell value={retention} tone={retentionTone(retention)} label="Giữ chân" /></>;
}

const SCHEDULED_STATUSES: readonly VideoCard["status"][] = ["awaiting_approval", "held", "ready"];

/** Giờ đăng hiện cho video chưa lên: chờ duyệt/chờ đăng hiện giờ hẹn hoặc "Chưa hẹn giờ". */
function PublishLabel({ video, now }: { video: VideoCard; now: Date }) {
  if (!SCHEDULED_STATUSES.includes(video.status)) return null;
  return <span className="inline-flex items-center gap-1 text-sm text-muted"><Clock3 size={CLOCK_ICON_SIZE} aria-hidden="true" /> {describePublishAt(video.publishAt ? new Date(video.publishAt) : null, now)}</span>;
}

/** Thuộc tính một dòng danh sách video. */
interface RowProps {
  /** Video của dòng. */
  video: VideoCard;
  /** Lượt xem đã đồng bộ. */
  snapshot: YtStatsMap;
  /** CTR và giữ chân đã đồng bộ. */
  insights?: VideoInsightsSnapshot;
  /** Dòng đang mở ở panel phải. */
  active: boolean;
  /** Dòng mở bằng địa chỉ. */
  opened: boolean;
  /** Địa chỉ mở dòng. */
  openHref: string;
  /** Điểm QC và Kịch bản. */
  scores: ReviewScores | undefined;
  /** Bây giờ. */
  now: Date;
  review?: FootballReview;
}

const APPROVAL_STATUSES: readonly VideoCard["status"][] = ["awaiting_approval", "held"];

function ReviewLine({ video, review }: { video: VideoCard; review: FootballReview }) {
  if (!APPROVAL_STATUSES.includes(video.status)) return null;

  const deadline = describeFootballDeadline(review);
  const tone = review.expired ? "text-danger" : "text-amber-300";

  return <p className={`text-sm lg:text-xs ${tone}`}>{deadline} · {review.warnings.length} cảnh báo</p>;
}

/**
 * Một dòng danh sách. Điện thoại: ảnh + tiêu đề 2 dòng + trạng thái, giờ đăng, điểm QC/Kịch bản; chạm cả dòng mở tờ duyệt.
 * Desktop giữ dòng gọn một hàng (ô chọn, tiến độ, lượt xem, CTR, giữ chân). `active` tô dòng mở sẵn ở panel phải; `opened` chỉ khi URL có `?v=`.
 * @param props - video, số liệu đồng bộ, trạng thái mở
 * @returns dòng danh sách
 */
export function VideoRow({ video, snapshot, insights, active, opened, openHref, scores, now, review }: RowProps) {
  const title = videoTitle(video);
  const channel = channelName(video.channel);
  const origin = channel === video.seriesTitle ? video.seriesTitle : `${video.seriesTitle} · ${channel}`;
  const highlight = active ? "lg:bg-accent-2/[.07] lg:shadow-[inset_2px_0_0_var(--accent-2)]" : "";

  return (
    <li data-video-row={video.id} aria-current={active ? "true" : undefined}
      className={`group relative flex items-start gap-3 px-3 py-3 active:bg-white/[.06] sm:px-4 lg:items-center lg:py-2 ${opened ? "max-lg:bg-accent-2/[.07]" : ""} ${highlight} ${active ? "" : "hover:bg-white/[.03]"}`}>
      <span className="max-lg:hidden"><RowCheck id={video.id} label={title} /></span>
      <Thumb video={video} className="aspect-video w-28 lg:aspect-auto lg:h-[50px] lg:w-[88px]" />
      <div className="min-w-0 flex-1 space-y-1 lg:min-w-40 lg:space-y-0">
        {/* Link phủ cả dòng (after:inset-0) — checkbox nằm trên nhờ z-index. */}
        <Link href={openHref} scroll={false} title={title} className="line-clamp-2 text-base font-semibold leading-snug after:absolute after:inset-0 hover:underline lg:block lg:truncate lg:text-sm">{title}</Link>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 lg:hidden">
          <StageChip video={video} className="" />
          <PublishLabel video={video} now={now} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 lg:hidden">
          <ScoreChip label="QC" value={scores?.qc ?? null} />
          <ScoreChip label="Kịch bản" value={scores?.doctor ?? null} />
        </div>
        <div className="mt-0.5 flex min-w-0 items-center gap-2 text-sm text-muted lg:text-xs">
          <span className="truncate" title={origin}>{origin}</span>
          <Reason video={video} />
        </div>
        {review && <ReviewLine video={video} review={review} />}
      </div>
      <div className="hidden w-28 shrink-0 lg:block"><ProgressBar video={video} /></div>
      {(video.youtubeVideoId || video.youtubeShortId) && (
        <span className="relative z-10 hidden 2xl:inline">
          <YtStats longId={video.youtubeVideoId} shortId={video.youtubeShortId} initial={{ long: video.youtubeVideoId ? snapshot[video.youtubeVideoId] : undefined, short: video.youtubeShortId ? snapshot[video.youtubeShortId] : undefined }} />
        </span>
      )}
      <InsightCells insight={video.youtubeVideoId ? insights?.[video.youtubeVideoId] : undefined} />
      <StageChip video={video} className="hidden w-[92px] shrink-0 lg:block" />
    </li>
  );
}

/** Thẻ Kanban gọn: ảnh lớn + tiêu đề + tiến độ; bấm = mở ở dạng danh sách với panel. */
export function VideoBoardCard({ video, openHref }: { video: VideoCard; openHref: string }) {
  const title = videoTitle(video);
  return (
    <li className="relative rounded-md border border-border bg-surface-1 p-2 hover:border-accent-2/40">
      <Thumb video={video} className="aspect-video w-full" />
      <div className="mt-2 flex items-start gap-2">
        <RowCheck id={video.id} label={title} />
        <Link href={openHref} title={title} className="line-clamp-2 text-xs font-semibold leading-snug after:absolute after:inset-0">{title}</Link>
      </div>
      <p className="mt-1 truncate text-xs text-muted">{video.seriesTitle}</p>
      <div className="mt-1.5 text-xs"><Reason video={video} /></div>
      <div className="mt-1.5"><ProgressBar video={video} /></div>
    </li>
  );
}
