/** Chữ và số của một dòng video. Thuần, theo giờ Việt Nam. */
import { videoTitle } from "@/components/studio-cards";
import { assetUrl } from "@/lib/asset-url";
import { describeFootballDeadline, type FootballReview } from "@/lib/football/edition-review";
import { formatCount } from "@/lib/format-count";
import { clockVn, vnDayIndex } from "@/lib/home-schedule";
import { thumbTextOf } from "@/lib/home/recent-videos";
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
import { classifyVideoError, shortReason } from "./video-error";

/** Số ô màu dự phòng cho ảnh bìa. */
const TILES = ["a", "b", "c", "d"];

/** File ảnh bìa thật; ảnh cảnh không làm bìa. */
const COVER_FILE = "thumbnail.jpg";

/** Phần trăm của tiến độ 0–1. */
const PERCENT = 100;

/** Giây trong một giờ. */
const SECONDS_PER_HOUR = 3600;

/** Giây trong một phút. */
const SECONDS_PER_MINUTE = 60;

/** Ghi số không thêm số 0 đứng trước. */
const PLAIN_NUMBER = "numeric";

/** Cách ghi ngày/tháng ngắn theo giờ Việt Nam. */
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
  return video.publishTitle?.trim() || videoTitle(video);
}

/**
 * @param video - thẻ video
 * @returns ảnh bìa thật và chữ ô dự phòng
 */
export function hubThumb(video: VideoCard & Pick<HubCard, "thumbText">): HubThumb {
  const isOwnCover = video.hasThumb && video.thumbFile === COVER_FILE;
  const uploaded = isOwnCover ? assetUrl(video.id, video.thumbFile, video.thumbVersion) : null;
  const src = video.ytThumb ?? uploaded;
  const text = video.thumbText?.trim() || thumbTextOf(video.chapterTitle);
  const tile = TILES[video.id % TILES.length]!;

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
 * @param video - thẻ video
 * @param now - bây giờ
 * @returns giờ hẹn: hôm nay ghi giờ, khác ngày thêm ngày, quá hạn ghi số ngày
 */
export function whenText(video: Pick<VideoCard, "publishAt" | "status">, now: Date): HubWhen {
  if (!video.publishAt) {
    return { text: "Chưa hẹn", isLate: false };
  }

  const at = new Date(video.publishAt);
  const isPast = at.getTime() <= now.getTime();
  if (isPast && video.status !== RenderStatus.Published) {
    const late = lateText(vnDayIndex(now) - vnDayIndex(at));

    return { text: late, isLate: true };
  }

  const isToday = vnDayIndex(at) === vnDayIndex(now);
  const day = isToday ? "nay" : dayMonth(at);
  const text = `${clockVn(at)} ${day}`;

  return { text, isLate: false };
}

/**
 * @param days - số ngày đã quá giờ hẹn
 * @returns chữ báo trễ
 */
function lateText(days: number): string {
  const text = days > 0 ? `Quá ${days} ngày` : "Quá giờ hẹn";

  return text;
}

/**
 * @param text - chữ trạng thái
 * @returns nhãn đến lượt chủ kênh
 */
function yours(text: string): HubLabel {
  return { text, tone: HubTone.Accent };
}

/**
 * @param video - video dựng xong hoặc bị giữ, đã có bản xuất
 * @returns câu nói vì sao cần xem
 */
function reviewSub(video: HubCard): string {
  if (video.metadataPending) {
    return "Thẻ chưa đạt";
  }

  const isQcHold = QC_REVIEW_ERROR.test(video.error ?? "");
  const sub = isQcHold ? "Máy QC giữ" : "Đã dựng xong";

  return sub;
}

/**
 * @param wait - việc đang chờ trình duyệt
 * @returns vướng gì và câu phụ
 */
function browserWhy(wait: HubWait): { why: HubLabel; sub: string } {
  const isArt = wait.kind === HubWaitKind.Art;
  const label = isArt ? WEB_ARTIST_STATE_LABEL : WEB_TEXT_HEADING;
  const why = yours(label);
  const sub = isArt ? `${wait.done}/${wait.total} ảnh · mở extension` : "Mở extension";

  return { why, sub };
}

/**
 * @param doctor - điểm Script Doctor
 * @returns vướng gì và câu phụ
 */
function scriptWhy(doctor: number | null): { why: HubLabel; sub: string } {
  const why = yours("Kịch bản bị giữ");
  const sub = doctor === null ? "Cần sửa chương" : `Doctor ${Math.round(doctor)}`;

  return { why, sub };
}

/**
 * @param placed - video chờ chủ kênh
 * @param doctor - điểm Script Doctor
 * @returns vướng gì và câu phụ
 */
function waitingWhy({ video, wait }: HubItem, doctor: number | null): { why: HubLabel; sub: string } {
  if (wait) {
    return browserWhy(wait);
  }

  if (!video.hasExport) {
    return scriptWhy(doctor);
  }

  const isApprovable = canOwnerApprove(video);
  const label = isApprovable ? "Chờ bạn xem" : "Đang giữ lại";
  const why = yours(label);
  const held = video.error ? shortReason(video.error) : "";
  const sub = isApprovable ? reviewSub(video) : held;

  return { why, sub };
}

/**
 * @param video - video lỗi
 * @returns loại lỗi
 */
function failedWhy(video: HubCard): { why: HubLabel; sub: string } {
  const label = video.error ? classifyVideoError(video.error).label : "Lỗi dựng";
  const why = { text: label, tone: HubTone.Bad };
  const sub = canOwnerApprove(video) ? "Xem rồi duyệt được" : "Lỗi dựng";

  return { why, sub };
}

/**
 * @param video - video chờ đăng
 * @returns chờ đăng hay đăng lỗi
 */
function readyWhy(video: HubCard): { why: HubLabel; sub: string } {
  if (video.uploadStatus !== FAILED_UPLOAD_STATUS) {
    return { why: yours("Chờ đăng"), sub: "" };
  }

  const why = { text: "Đăng lỗi", tone: HubTone.Bad };
  const sub = video.error ? shortReason(video.error) : "";

  return { why, sub };
}

/**
 * @param video - video của máy
 * @returns đang dựng hay chờ dựng, kèm bước
 */
function runningWhy(video: HubCard): { why: HubLabel; sub: string } {
  const text = video.status === RenderStatus.Rendering ? "Đang dựng" : "Chờ dựng";
  const why = { text, tone: HubTone.Run };

  return { why, sub: video.live ?? "" };
}

/**
 * @param review - bản tin bóng đá chờ duyệt
 * @returns còn duyệt được hay đã quá hạn, kèm hạn đăng và số cảnh báo
 */
function editionWhy(review: FootballReview): { why: HubLabel; sub: string } {
  const why = review.expired ? { text: "Quá hạn đăng", tone: HubTone.Bad } : yours("Chờ bạn xem");
  const deadline = describeFootballDeadline(review);
  const sub = `${deadline} · ${review.warnings.length} cảnh báo`;

  return { why, sub };
}

/** Cách nói "vướng gì" theo khối. */
const GROUP_WHY: Record<HubGroup, (placed: HubItem, doctor: number | null) => { why: HubLabel | null; sub: string }> = {
  [HubGroup.Waiting]: waitingWhy,
  [HubGroup.Failed]: ({ video }) => failedWhy(video),
  [HubGroup.Ready]: ({ video }) => readyWhy(video),
  [HubGroup.Running]: ({ video }) => runningWhy(video),
  [HubGroup.Published]: () => ({ why: null, sub: "" }),
};

/**
 * @param insight - CTR, giữ chân đã đồng bộ
 * @param views - lượt xem đã đồng bộ
 * @returns ba số đã định dạng, thiếu số hiện gạch
 */
export function metricsOf(insight: VideoInsight | undefined, views: number | undefined): HubMetrics {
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
  const { why, sub } = isEdition ? editionWhy(review) : GROUP_WHY[group](item, doctor);
  const when = whenText(video, now);
  const percent = Math.round((video.pct ?? 0) * PERCENT);
  const metrics = metricsOf(insight, views);

  return { id: video.id, title, thumb, chapter, series, duration, step, publishedText, why, sub, when, percent, metrics };
}

/**
 * @param videos - video chờ chủ kênh
 * @param now - bây giờ
 * @returns video có giờ hẹn gần nhất còn ở phía trước
 */
function nearestUpcoming(videos: HubCard[], now: Date): HubCard | undefined {
  const isAhead = (video: HubCard) => Date.parse(video.publishAt ?? "") > now.getTime();
  const ahead = videos.filter(isAhead);
  const sorted = ahead.sort((a, b) => Date.parse(a.publishAt!) - Date.parse(b.publishAt!));

  return sorted[0];
}

/**
 * @param input - video đã xếp nhóm và bây giờ
 * @returns câu tóm tắt dưới tiêu đề trang
 */
export function summaryText({ items, now }: { items: HubItem[]; now: Date }): string {
  const live = items.filter((item) => !item.isStopped);
  const waiting = live.filter((item) => item.group === HubGroup.Waiting).map((item) => item.video);
  const running = live.filter((item) => item.group === HubGroup.Running).length;
  const next = nearestUpcoming(waiting, now);
  const nearest = next ? `, hẹn đăng ${whenText(next, now).text}` : "";
  const waitingText = waiting.length ? `${waiting.length} video chờ bạn${nearest}.` : "Không có video nào chờ bạn.";
  const text = running ? `${waitingText} ${running} video đang dựng.` : waitingText;

  return text;
}
