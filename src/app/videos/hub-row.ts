import { videoTitle } from "@/components/studio-cards";
import { assetUrl } from "@/lib/asset-url";
import { describeFootballDeadline, type FootballReview } from "@/lib/football/edition-review";
import { formatCount } from "@/lib/format-count";
import { clockVn, vnDayIndex } from "@/lib/home-schedule";
import { thumbTextOf } from "@/lib/home/recent-videos";
import type { LiveStats, YtStatsMap } from "@/lib/live/types";
import type { HubCard, VideoCard } from "@/lib/studio";
import { NO_VALUE_TEXT } from "@/lib/studio/constants/metric-tone.constant";
import type { MetricTone } from "@/lib/studio/enums/MetricTone.enum";
import { ctrTone, percentText, retentionTone } from "@/lib/studio/metric-tone";
import type { VideoInsight } from "@/lib/video-insights-snapshot";
import { canOwnerApprove, QC_REVIEW_ERROR, REVIEW_STATUSES } from "@/lib/video-review";
import { WEB_ARTIST_STATE_LABEL } from "@/lib/web-artist/constants/web-artist.constant";
import { WEB_TEXT_HEADING } from "@/lib/web-text/constants/web-text.constant";
import { RenderStatus } from "./[id]/timeline/enums/RenderStatus.enum";
import { FAILED_UPLOAD_STATUS } from "./[id]/constants/video-detail.constant";
import { HubGroup } from "./enums/HubGroup.enum";
import { HubTone } from "./enums/HubTone.enum";
import { HubWaitKind } from "./enums/HubWaitKind.enum";
import type { HubItem, HubWait } from "./hub-model";
import { classifyVideoError, UNKNOWN_CLASS } from "./video-error";

const FALLBACK_TILE = "a";

const TILES = [FALLBACK_TILE, "b", "c", "d"];

const COVER_FILE = "thumbnail.jpg";

const PERCENT = 100;

const SECONDS_PER_HOUR = 3600;

const SECONDS_PER_MINUTE = 60;

const PLAIN_NUMBER = "numeric";

const DAY_MONTH_FORMAT = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: PLAIN_NUMBER, month: PLAIN_NUMBER });

/** Nhãn chữ trạng thái kèm màu. */
export interface HubLabel {
  /** Chữ. */
  text: string;
  /** Màu. */
  tone: HubTone;
}

/** Giờ hẹn đăng của dòng. */
export interface HubWhen {
  /** Chữ. */
  text: string;
  /** Đã quá giờ hẹn mà chưa đăng. */
  isLate: boolean;
}

/** Ba số hiệu quả đã định dạng. */
export interface HubMetrics {
  /** Lượt xem. */
  views: string;
  /** CTR. */
  ctr: string;
  /** Mức CTR. */
  ctrTone: MetricTone;
  /** Giữ chân phút 2. */
  min2: string;
  /** Mức giữ chân. */
  min2Tone: MetricTone;
}

/** Ảnh bìa hoặc ô chữ dự phòng. */
export interface HubThumb {
  /** Địa chỉ ảnh; null khi chưa có. */
  src: string | null;
  /** Chữ ô dự phòng. */
  text: string;
  /** Màu ô dự phòng. */
  tile: string;
}

/** Một dòng đã diễn giải. */
export interface HubRowModel {
  /** Video. */
  id: number;
  /** Tiêu đề. */
  title: string;
  /** Ảnh bìa. */
  thumb: HubThumb;
  /** "Ch.40". */
  chapter: string;
  /** Tên truyện khi không phải truyện tự viết hằng ngày. */
  series: string | null;
  /** Thời lượng. */
  duration: string | null;
  /** Bước máy đang làm. */
  step: string | null;
  /** "đăng 21/12". */
  publishedText: string | null;
  /** Vướng gì; null với video đã đăng. */
  why: HubLabel | null;
  /** Câu phụ dưới "vướng gì". */
  sub: string;
  /** Giờ hẹn. */
  when: HubWhen;
  /** Phần trăm đã dựng. */
  percent: number;
  /** Số hiệu quả. */
  metrics: HubMetrics;
}

/** Đầu vào diễn giải một dòng. */
export interface HubRowInput {
  /** Video đã xếp nhóm. */
  item: HubItem;
  /** Bây giờ. */
  now: Date;
  /** Điểm Script Doctor. */
  doctor: number | null;
  /** CTR, giữ chân đã đồng bộ. */
  insight: VideoInsight | undefined;
  /** Lượt xem đã đồng bộ. */
  views: number | undefined;
  /** Bản tin bóng đá: hạn đăng và cảnh báo; vắng với kênh khác. */
  review?: FootballReview;
}

/**
 * @param video - thẻ video
 * @returns tiêu đề video đã duyệt, chưa có thì tiêu đề chương
 */
export function hubTitle(video: VideoCard & Pick<HubCard, "publishTitle">): string {
  return trimmed(video.publishTitle) ?? videoTitle(video);
}

/**
 * @param video - thẻ video
 * @returns ảnh bìa thật và chữ ô dự phòng
 */
export function hubThumb(video: VideoCard & Pick<HubCard, "thumbText">): HubThumb {
  const isOwnCover = video.hasThumb && video.thumbFile === COVER_FILE;
  const uploaded = isOwnCover ? assetUrl(video.id, video.thumbFile, video.thumbVersion) : null;
  const src = video.ytThumb ?? uploaded;
  const text = trimmed(video.thumbText) ?? thumbTextOf(video.chapterTitle);
  const tile = TILES.at(video.id % TILES.length) ?? FALLBACK_TILE;

  return { src, text, tile };
}

/**
 * @param video - thẻ video
 * @returns "Ch.40" hoặc "Ch.1–3"
 */
export function chapterLabel(video: VideoCard): string {
  const range = video.compilation ? `${video.compilation.from}–${video.compilation.to}` : String(video.chapterNo);

  return `Ch.${range}`;
}

/**
 * @param seconds - thời lượng
 * @returns "2:21:55" hoặc "23:31"; null khi chưa có
 */
export function durationText(seconds: number | null): string | null {
  if (!seconds || seconds <= 0) {
    return null;
  }

  const hours = Math.floor(seconds / SECONDS_PER_HOUR);
  const insideHour = seconds % SECONDS_PER_HOUR;
  const minuteRatio = insideHour / SECONDS_PER_MINUTE;
  const minutes = Math.floor(minuteRatio);
  const pad = (value: number) => String(value).padStart(2, "0");
  const restSeconds = seconds % SECONDS_PER_MINUTE;
  const whole = Math.floor(restSeconds);
  const rest = pad(whole);
  const short = `${minutes}:${rest}`;
  const long = `${hours}:${pad(minutes)}:${rest}`;
  const text = hours ? long : short;

  return text;
}

/**
 * @param date - thời điểm
 * @returns "31/12" theo giờ Việt Nam
 */
export function dayMonth(date: Date): string {
  const parts = DAY_MONTH_FORMAT.formatToParts(date);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  const day = part("day");
  const month = part("month");
  const text = `${day}/${month}`;

  return text;
}

/**
 * @param input - thẻ video và bây giờ
 * @returns giờ hẹn: hôm nay ghi giờ, khác ngày thêm ngày, quá hạn ghi số ngày
 */
export function whenText({ video, now }: { video: Pick<VideoCard, "publishAt" | "status">; now: Date }): HubWhen {
  if (!video.publishAt) {
    return { text: "Chưa hẹn", isLate: false };
  }

  const at = new Date(video.publishAt);
  const isPast = at.getTime() <= now.getTime();
  if (isPast && !hasStatus({ video, status: RenderStatus.Published })) {
    const late = lateText(vnDayIndex(now) - vnDayIndex(at));

    return { text: late, isLate: true };
  }

  const isToday = vnDayIndex(at) === vnDayIndex(now);
  const day = isToday ? "nay" : dayMonth(at);
  const text = `${clockVn(at)} ${day}`;

  return { text, isLate: false };
}

function lateText(days: number): string {
  const text = days > 0 ? `Quá ${days} ngày` : "Quá giờ hẹn";

  return text;
}

interface WhyInput {
  item: HubItem;
  doctor: number | null;
}

function trimmed(value: string | null): string | null {
  const text = value?.trim();

  return text === "" ? null : (text ?? null);
}

/**
 * @param input - thẻ video và trạng thái cần so
 * @returns video đang ở đúng trạng thái đó
 */
export function hasStatus({ video, status }: { video: Pick<VideoCard, "status">; status: VideoCard["status"] }): boolean {
  return video.status === status;
}

function rowReason(error: string | null): string {
  if (!error) {
    return "";
  }

  const { id, label } = classifyVideoError(error);

  return id === UNKNOWN_CLASS ? error : label;
}

/**
 * @param video - thẻ video
 * @returns phần trăm đã dựng, số nguyên
 */
export function buildPercent({ pct }: Pick<VideoCard, "pct">): number {
  return Math.round((pct ?? 0) * PERCENT);
}

/**
 * @param video - thẻ video
 * @returns mã YouTube của bản đã đăng; Short đăng riêng dùng mã Short
 */
export function youtubeIdOf(video: Pick<VideoCard, "status" | "youtubeVideoId" | "youtubeShortId">): string | null {
  const isPublished = hasStatus({ video, status: RenderStatus.Published });
  const shortId = isPublished ? video.youtubeShortId : null;

  return video.youtubeVideoId ?? shortId;
}

/**
 * @param input - lượt xem đã đồng bộ và mã YouTube
 * @returns lượt xem; undefined khi video chưa có trong bản đồng bộ
 */
export function syncedViews({ stats, youtubeId }: { stats: Pick<LiveStats, "videos">; youtubeId: string }): number | undefined {
  const viewsById: Partial<YtStatsMap> = stats.videos;

  return viewsById[youtubeId]?.views;
}

function yours(text: string): HubLabel {
  return { text, tone: HubTone.Accent };
}

function reviewSub(video: HubCard): string {
  if (video.metadataPending) {
    return "Thẻ chưa đạt";
  }

  const isQcHold = QC_REVIEW_ERROR.test(video.error ?? "");
  const sub = isQcHold ? "Máy QC giữ" : "Đã dựng xong";

  return sub;
}

function browserWhy(wait: HubWait): { why: HubLabel; sub: string } {
  const isArt = wait.kind === HubWaitKind.Art;
  const label = isArt ? WEB_ARTIST_STATE_LABEL : WEB_TEXT_HEADING;
  const why = yours(label);
  const sub = isArt ? `${wait.done}/${wait.total} ảnh · mở extension` : "Mở extension";

  return { why, sub };
}

/**
 * @param input - video và đã có bản xuất chưa
 * @returns bị giữ ở khâu kịch bản, chưa dựng; Short và video tải lên lỗi có lý do khác
 */
export function isScriptHeld({ video, hasExport }: { video: Pick<VideoCard, "status" | "shortClip" | "uploadStatus">; hasExport: boolean }): boolean {
  const isHeld = REVIEW_STATUSES.includes(video.status);
  const hasOtherCause = Boolean(video.shortClip) || video.uploadStatus === FAILED_UPLOAD_STATUS;

  return isHeld && !hasExport && !hasOtherCause;
}

function scriptWhy(doctor: number | null): { why: HubLabel; sub: string } {
  const why = yours("Kịch bản bị giữ");
  const sub = doctor === null ? "Cần sửa chương" : `Doctor ${Math.round(doctor)}`;

  return { why, sub };
}

function waitingWhy({ item: { video, wait }, doctor }: WhyInput): { why: HubLabel; sub: string } {
  if (wait) {
    return browserWhy(wait);
  }

  if (isScriptHeld({ video, hasExport: video.hasExport })) {
    return scriptWhy(doctor);
  }

  const isApprovable = video.hasExport && canOwnerApprove(video);
  const label = isApprovable ? "Chờ bạn xem" : "Đang giữ lại";
  const why = yours(label);
  const held = rowReason(video.error);
  const sub = isApprovable ? reviewSub(video) : held;

  return { why, sub };
}

function failedWhy(video: HubCard): { why: HubLabel; sub: string } {
  const { id, label, fix } = classifyVideoError(video.error ?? "");
  const why = { text: label, tone: HubTone.Bad };
  const detail = id === UNKNOWN_CLASS ? rowReason(video.error) : fix;
  const sub = canOwnerApprove(video) ? "Xem rồi duyệt được" : detail;

  return { why, sub };
}

function readyWhy(video: HubCard): { why: HubLabel; sub: string } {
  if (video.uploadStatus !== FAILED_UPLOAD_STATUS) {
    return { why: yours("Chờ đăng"), sub: "" };
  }

  const why = { text: "Đăng lỗi", tone: HubTone.Bad };
  const sub = rowReason(video.error);

  return { why, sub };
}

function runningWhy(video: HubCard): { why: HubLabel; sub: string } {
  const text = hasStatus({ video, status: RenderStatus.Rendering }) ? "Đang dựng" : "Chờ dựng";
  const why = { text, tone: HubTone.Run };

  return { why, sub: video.live ?? "" };
}

function editionWhy(review: FootballReview): { why: HubLabel; sub: string } {
  const why = review.expired ? { text: "Quá hạn đăng", tone: HubTone.Bad } : yours("Chờ bạn xem");
  const deadline = describeFootballDeadline(review);
  const sub = `${deadline} · ${review.warnings.length} cảnh báo`;

  return { why, sub };
}

const GROUP_WHY: Record<HubGroup, (input: WhyInput) => { why: HubLabel | null; sub: string }> = {
  [HubGroup.Waiting]: waitingWhy,
  [HubGroup.Failed]: ({ item: { video } }) => failedWhy(video),
  [HubGroup.Ready]: ({ item: { video } }) => readyWhy(video),
  [HubGroup.Running]: ({ item: { video } }) => runningWhy(video),
  [HubGroup.Published]: () => ({ why: null, sub: "" }),
};

/**
 * @param input - CTR, giữ chân và lượt xem đã đồng bộ
 * @returns ba số đã định dạng, thiếu số hiện gạch
 */
export function metricsOf({ insight, views }: Pick<HubRowInput, "insight" | "views">): HubMetrics {
  const ctr = insight?.ctr ?? null;
  const min2 = insight?.min2 ?? null;
  const seen = views ?? insight?.views ?? null;
  const viewsText = seen === null ? NO_VALUE_TEXT : formatCount(seen);

  return {
    views: viewsText,
    ctr: percentText(ctr),
    ctrTone: ctrTone(ctr),
    min2: percentText(min2),
    min2Tone: retentionTone(min2),
  };
}

/**
 * @param input - video, điểm và số đã đồng bộ
 * @returns dòng đã diễn giải
 */
export function describeRow({ item, now, doctor, insight, views, review }: HubRowInput): HubRowModel {
  const { video, group } = item;
  const title = hubTitle(video);
  const thumb = hubThumb(video);
  const chapter = chapterLabel(video);
  const series = video.isAutopilot ? null : video.seriesTitle;
  const duration = durationText(video.durationSec);
  const step = group === HubGroup.Running ? video.live : null;
  const publishedDay = group === HubGroup.Published && video.publishAt ? dayMonth(new Date(video.publishAt)) : null;
  const publishedText = publishedDay ? `đăng ${publishedDay}` : null;
  const isEdition = review && REVIEW_STATUSES.includes(video.status);
  const { why, sub } = isEdition ? editionWhy(review) : GROUP_WHY[group]({ item, doctor });
  const when = whenText({ video, now });
  const percent = buildPercent(video);
  const metrics = metricsOf({ insight, views });

  return { id: video.id, title, thumb, chapter, series, duration, step, publishedText, why, sub, when, percent, metrics };
}

function nearestUpcoming({ videos, now }: { videos: HubCard[]; now: Date }): HubCard | undefined {
  const dated = videos.map((video) => ({ video, time: Date.parse(video.publishAt ?? "") }));
  const ahead = dated.filter(({ time }) => time > now.getTime());
  const soonest = ahead.toSorted((a, b) => a.time - b.time).at(0);

  return soonest?.video;
}

/**
 * @param input - video đã xếp nhóm và bây giờ
 * @returns câu tóm tắt dưới tiêu đề trang
 */
export function summaryText({ items, now }: { items: HubItem[]; now: Date }): string {
  const live = items.filter((item) => !item.isStopped);
  const waiting = live.filter((item) => item.group === HubGroup.Waiting).map((item) => item.video);
  const running = live.filter((item) => item.group === HubGroup.Running).length;
  const next = nearestUpcoming({ videos: waiting, now });
  const nearest = next ? `, hẹn đăng ${whenText({ video: next, now }).text}` : "";
  const waitingText = waiting.length ? `${waiting.length} video chờ bạn${nearest}.` : "Không có video nào chờ bạn.";
  const text = running ? `${waitingText} ${running} video đang dựng.` : waitingText;

  return text;
}
