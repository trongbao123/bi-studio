import { ShelfFilter } from "@/app/stories/enums/ShelfFilter.enum";
import { StoriesView } from "@/app/stories/enums/StoriesView.enum";
import { StoryTab } from "@/app/stories/enums/StoryTab.enum";
import { storiesHref, type StoriesQuery } from "@/app/stories/story-board-view";
import { describeChannelProgress } from "@/lib/story-flow/today";
import { MS_PER_DAY, pickBestVideo, pickWorstVideo } from "@/lib/video-highlights";
import type { ChannelDailyView } from "@/lib/youtube-analytics";
import {
  AXIS_LABEL_COUNT, AXIS_ROUND_STEP, CHANNEL_CARD_STATUS_LABELS, CHART_SIZE, MIN2_GAP_POINTS, MIN2_SAME_TEXT, MIN_DAYS_FOR_TREND,
  DATE_LOCALE, NO_PUBLISH_DATE_LABEL, NO_VIDEO_SENTENCE, OFFLINE_SENTENCE, PERCENT_SCALE, VN_TIME_ZONE, WEEK_DAYS, YOUTUBE_CONNECT_PATH, ISO_DAY_LENGTH,
} from "./constants/channel-page.constant";
import { ChannelCardStatus } from "./enums/ChannelCardStatus.enum";
import { Min2GapTone } from "./enums/Min2GapTone.enum";
import { VideoHighlight } from "./enums/VideoHighlight.enum";

/** Số liệu và trạng thái nguồn của một thẻ kênh. */
export interface ChannelCardInput {
  /** Khoá kênh. */
  key: string;
  /** Tên hiển thị của kênh. */
  name: string;
  /** Kênh mất kết nối YouTube, hoặc chưa nối kênh. */
  isDisconnected: boolean;
  /** Giờ xem 12 tháng; null khi chưa có số. */
  hours: number | null;
  /** Mốc giờ xem. */
  goalHours: number;
  /** Số đăng ký; null khi chưa có số. */
  subs: number | null;
  /** Mốc đăng ký. */
  goalSubs: number;
  /** Câu lỗi tiếng Việt cố định của lượt đồng bộ; null khi không lỗi. */
  snapshotError: string | null;
  /** Số bản đăng của kênh trong danh sách. */
  videoCount: number;
  /** Lượt xem cả kênh theo ngày; undefined/null = chưa có số theo ngày. */
  daily: ChannelDailyView[] | null | undefined;
}

/** Một điểm của biểu đồ, toạ độ phần trăm trong khung 100×100 (y=0 là đỉnh). */
export interface ChartPoint {
  /** Vị trí ngang, 0–100. */
  x: number;
  /** Vị trí dọc, 0 là đỉnh trục. */
  y: number;
}

/** Nhãn của trục ngang. */
export interface AxisLabel {
  /** Ngày dạng "d/m". */
  text: string;
  /** Vị trí ngang, 0–100. */
  x: number;
}

/** Dữ liệu đã tính sẵn để vẽ biểu đồ lượt xem theo ngày. */
export interface DailySummary {
  /** Các điểm theo thứ tự ngày. */
  points: ChartPoint[];
  /** Tổng lượt xem của các ngày có số. */
  total: number;
  /** Đỉnh của trục dọc, bội của 10. */
  axisTop: number;
  /** Ba mốc trục dọc: đỉnh, nửa, 0. */
  yTicks: number[];
  /** Nhãn ngày của trục ngang. */
  xLabels: AxisLabel[];
}

/** Thẻ kênh đã tính xong, chỉ việc hiện. */
export interface ChannelCardModel {
  /** Khoá kênh. */
  key: string;
  /** Tên hiển thị của kênh. */
  name: string;
  /** Trạng thái của thẻ. */
  status: ChannelCardStatus;
  /** Chữ của trạng thái. */
  statusLabel: string;
  /** Câu nhận xét một dòng. */
  sentence: string;
  /** Giờ xem 12 tháng; null khi chưa có số. */
  hours: number | null;
  /** Mốc giờ xem. */
  goalHours: number;
  /** Số đăng ký; null khi chưa có số. */
  subs: number | null;
  /** Mốc đăng ký. */
  goalSubs: number;
  /** Phần trăm thanh giờ xem. */
  hoursPercent: number;
  /** Phần trăm thanh đăng ký. */
  subsPercent: number;
  /** Biểu đồ lượt xem theo ngày; null khi không vẽ. */
  daily: DailySummary | null;
  /** Đường dẫn cấp lại quyền; null khi kênh không mất kết nối. */
  reconnectHref: string | null;
}

/** Kênh đang chạy cần hiện trong bảng video. */
export interface ChannelRef {
  /** Khoá kênh. */
  key: string;
  /** Tên hiển thị của kênh. */
  name: string;
}

/** Một bản đăng YouTube (video dài hoặc Short) của một tập. */
export interface PublicationInput {
  /** Id video trên YouTube. */
  id: string;
  /** Id video của tập trong studio, đích của nút Xem video. */
  episodeId: number;
  /** Tên chương. */
  title: string;
  /** Khoá kênh. */
  channel: string;
  /** Là video ngắn (Short). */
  isShort: boolean;
  /** Giờ đăng dạng ISO; null khi chưa hẹn. */
  publishAt: string | null;
  /** Lượt xem; null khi chưa có số. */
  views: number | null;
  /** CTR (%) trong cửa sổ insights; null khi chưa có số. */
  ctr: number | null;
  /** % người xem còn ở phút 2; null khi chưa có số. */
  min2: number | null;
  /** Nhận định một câu của người phân tích; null khi chưa có. */
  insight: string | null;
}

/** Một dòng video đã tính xong. */
export interface VideoRowModel {
  /** Id video trên YouTube, dùng làm khoá dòng. */
  id: string;
  /** Id video của tập trong studio. */
  episodeId: number;
  /** Tên chương. */
  title: string;
  /** Là video ngắn (Short). */
  isShort: boolean;
  /** Lượt xem; null khi chưa có số. */
  views: number | null;
  /** CTR (%); null khi chưa có số. */
  ctr: number | null;
  /** % người xem còn ở phút 2; null khi chưa có số. */
  min2: number | null;
  /** So với mức chung của kênh bằng chữ; null khi thiếu số của video hoặc kênh. */
  min2Gap: string | null;
  /** Hướng lệch so với mức chung, để tô màu câu so sánh; null khi thiếu số. */
  min2GapTone: Min2GapTone | null;
  /** Ngày đăng theo giờ Việt Nam, dạng d/m/yyyy. */
  publishedLabel: string;
  /** Nhận định một câu; null khi chưa có. */
  insight: string | null;
  /** Nhãn kéo kênh lên/lùi; null khi không có. */
  highlight: VideoHighlight | null;
}

/** Nhóm video của một kênh. */
export interface VideoGroup {
  /** Khoá kênh. */
  channel: string;
  /** Tên hiển thị của kênh. */
  name: string;
  /** Các dòng sau khi lọc, lượt xem giảm dần. */
  rows: VideoRowModel[];
  /** Số dòng của kênh trước khi lọc. */
  totalCount: number;
  /** Đường dẫn tới video đang chờ duyệt của kênh. */
  pendingHref: string;
}

/** Đầu vào dựng các nhóm video. */
export interface VideoGroupsInput {
  /** Các kênh đang chạy, theo thứ tự hiện. */
  channels: ChannelRef[];
  /** Mọi bản đăng đã đọc; bản của kênh đã dừng bị bỏ. */
  publications: PublicationInput[];
  /** Giữ chân phút 2 trung bình của từng kênh; thiếu khoá hoặc null = chưa có số. */
  channelMin2: Readonly<Record<string, number | null>>;
  /** Bây giờ (epoch ms), để xét video đủ 7 ngày. */
  nowMs: number;
}

/** Đầu vào lọc các nhóm video. */
export interface VideoFilterInput {
  /** Các nhóm đã dựng. */
  groups: VideoGroup[];
  /** Chỉ một kênh; null = cả hai. */
  channel: string | null;
  /** Hiện cả video ngắn. */
  withShorts: boolean;
}

/** Kết quả lọc video theo kênh và công tắc Short. */
export interface VideoFilterResult {
  /** Các nhóm còn lại, dòng đã lọc. */
  groups: VideoGroup[];
  /** Có video nhưng bộ lọc loại hết. */
  isEmpty: boolean;
}

/**
 * Đường dẫn cấp lại quyền YouTube của một kênh.
 * @param channel - khoá kênh
 * @returns đường dẫn bắt đầu kết nối
 */
function reconnectHrefOf(channel: string): string {
  const encodedChannel = encodeURIComponent(channel);
  const href = `${YOUTUBE_CONNECT_PATH}?channel=${encodedChannel}`;

  return href;
}

/**
 * Ngày lịch lùi `daysBack` ngày so với một ngày.
 * @param day - ngày dạng YYYY-MM-DD
 * @param daysBack - số ngày lùi
 * @returns ngày dạng YYYY-MM-DD
 */
function dayBefore(day: string, daysBack: number): string {
  const earlierMs = Date.parse(`${day}T00:00:00Z`) - daysBack * MS_PER_DAY;

  return new Date(earlierMs).toISOString().slice(0, ISO_DAY_LENGTH);
}

/**
 * Tổng lượt xem của một khoảng ngày liền nhau.
 * @param viewsByDay - lượt xem theo ngày
 * @param lastDay - ngày cuối của khoảng
 * @param length - số ngày của khoảng
 * @returns tổng; null khi thiếu dù chỉ một ngày trong khoảng
 */
function sumDaysEndingAt(viewsByDay: ReadonlyMap<string, number>, lastDay: string, length: number): number | null {
  const daysBack = Array.from({ length }, (_, index) => index);
  const views = daysBack.map((back) => viewsByDay.get(dayBefore(lastDay, back)));
  if (views.some((value) => value === undefined)) {
    return null;
  }

  return views.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

/**
 * So lượt xem 7 ngày lịch gần nhất với 7 ngày lịch liền trước; ngày nào thiếu số thì không so.
 * @param daily - lượt xem theo ngày, tăng dần
 * @returns phần trăm chênh đã làm tròn; null khi thiếu ngày trong 14 ngày cuối hoặc tuần trước 0 lượt
 */
export function weekOverWeekPercent(daily: ChannelDailyView[]): number | null {
  if (daily.length < MIN_DAYS_FOR_TREND) {
    return null;
  }

  const dayEntries = daily.map((point) => [point.day, point.views] as const);
  const viewsByDay = new Map(dayEntries);
  const lastDay = daily[daily.length - 1].day;
  const previousLastDay = dayBefore(lastDay, WEEK_DAYS);
  const lastWeekViews = sumDaysEndingAt(viewsByDay, lastDay, WEEK_DAYS);
  const previousWeekViews = sumDaysEndingAt(viewsByDay, previousLastDay, WEEK_DAYS);
  const isMissingDays = lastWeekViews === null || previousWeekViews === null;
  if (isMissingDays || previousWeekViews === 0) {
    return null;
  }

  const change = (lastWeekViews - previousWeekViews) / previousWeekViews;

  return Math.round(change * PERCENT_SCALE);
}

/**
 * Câu nói xu hướng 7 ngày qua so với tuần trước.
 * @param percent - phần trăm chênh, null khi không so được
 * @returns câu xu hướng; rỗng khi không so được
 */
function describeTrend(percent: number | null): string {
  if (percent === null) {
    return "";
  }

  if (percent === 0) {
    return "Lượt xem 7 ngày qua ngang tuần trước.";
  }

  const direction = percent > 0 ? "cao hơn" : "thấp hơn";
  const magnitude = Math.abs(percent);
  const text = `Lượt xem 7 ngày qua ${direction} tuần trước ${magnitude}%.`;

  return text;
}

/**
 * Trạng thái theo xu hướng lượt xem.
 * @param percent - phần trăm chênh, null khi không so được
 * @returns Đang lên, Đang chậm lại hoặc Đang theo dõi
 */
function statusOfTrend(percent: number | null): ChannelCardStatus {
  if (percent === null || percent === 0) {
    return ChannelCardStatus.Watching;
  }

  return percent > 0 ? ChannelCardStatus.Rising : ChannelCardStatus.Slowing;
}

/**
 * Vị trí ngang của một điểm trong khung biểu đồ.
 * @param index - thứ tự điểm
 * @param count - tổng số điểm
 * @returns 0–100; một điểm duy nhất nằm giữa
 */
function xPercentOf(index: number, count: number): number {
  if (count === 1) {
    return CHART_SIZE / 2;
  }

  return (index / (count - 1)) * CHART_SIZE;
}

/**
 * Vị trí dọc của một điểm (0 là đỉnh trục).
 * @param views - lượt xem của điểm
 * @param axisTop - đỉnh trục dọc
 * @returns 0–100
 */
function yPercentOf(views: number, axisTop: number): number {
  return CHART_SIZE - (views / axisTop) * CHART_SIZE;
}

/**
 * Đỉnh trục dọc: lượt xem cao nhất làm tròn lên bội của 10, tối thiểu 10.
 * @param peak - lượt xem cao nhất
 * @returns đỉnh trục
 */
function axisTopOf(peak: number): number {
  const steps = Math.ceil(peak / AXIS_ROUND_STEP);
  const rounded = steps * AXIS_ROUND_STEP;

  return Math.max(AXIS_ROUND_STEP, rounded);
}

/**
 * Thứ tự điểm ứng với một ô nhãn trên trục ngang.
 * @param slot - ô nhãn, từ 0
 * @param lastIndex - thứ tự điểm cuối
 * @returns thứ tự điểm đã làm tròn
 */
function indexOfLabelSlot(slot: number, lastIndex: number): number {
  const lastSlot = AXIS_LABEL_COUNT - 1;
  const position = (slot * lastIndex) / lastSlot;

  return Math.round(position);
}

/**
 * Thứ tự các điểm được gắn nhãn trên trục ngang, rải đều và không trùng.
 * @param count - số điểm
 * @returns tối đa 5 thứ tự, tăng dần
 */
function labelIndexesOf(count: number): number[] {
  const lastIndex = count - 1;
  const slots = Array.from({ length: AXIS_LABEL_COUNT }, (_, slot) => slot);
  const spread = slots.map((slot) => indexOfLabelSlot(slot, lastIndex));

  return [...new Set(spread)];
}

/**
 * Ngày "YYYY-MM-DD" thành "d/m" bằng cắt chuỗi, không qua Date để khỏi lệch múi giờ.
 * @param day - ngày dạng YYYY-MM-DD
 * @returns ngày/tháng không số 0 đầu
 */
function formatDayMonth(day: string): string {
  const dayOfMonth = Number(day.slice(8, 10));
  const month = Number(day.slice(5, 7));
  const text = `${dayOfMonth}/${month}`;

  return text;
}

/**
 * Tính sẵn mọi thứ để vẽ biểu đồ lượt xem theo ngày.
 * @param daily - lượt xem theo ngày, tăng dần, ít nhất một điểm
 * @returns tổng, trục, điểm và nhãn
 */
export function summarizeDailyViews(daily: ChannelDailyView[]): DailySummary {
  const total = daily.reduce((sum, point) => sum + point.views, 0);
  const peak = Math.max(...daily.map((point) => point.views));
  const axisTop = axisTopOf(peak);
  const points = daily.map((point, index) => ({ x: xPercentOf(index, daily.length), y: yPercentOf(point.views, axisTop) }));
  const labelIndexes = labelIndexesOf(daily.length);
  const xLabels = labelIndexes.map((index) => ({ text: formatDayMonth(daily[index].day), x: xPercentOf(index, daily.length) }));

  return { points, total, axisTop, yTicks: [axisTop, axisTop / 2, 0], xLabels };
}

/**
 * Dựng thẻ một kênh. Mất kết nối thắng chưa có video; còn lại nêu tiến độ kiếm tiền và xu hướng nếu có đủ số theo ngày.
 * @param cardInput - số liệu, cờ kết nối và số theo ngày của kênh
 * @returns thẻ đã tính xong
 */
export function buildChannelCard(cardInput: ChannelCardInput): ChannelCardModel {
  const { key, name, hours, subs, goalHours, goalSubs } = cardInput;
  const progress = describeChannelProgress({ hours, goalHours, subs, goalSubs });
  const shared = { key, name, hours, subs, goalHours, goalSubs, hoursPercent: progress.hoursPercent, subsPercent: progress.subsPercent };
  if (cardInput.isDisconnected) {
    const status = ChannelCardStatus.Offline;

    return { ...shared, status, statusLabel: CHANNEL_CARD_STATUS_LABELS[status], sentence: OFFLINE_SENTENCE, daily: null, reconnectHref: reconnectHrefOf(key) };
  }

  if (cardInput.videoCount === 0) {
    const status = ChannelCardStatus.NoVideo;

    return { ...shared, status, statusLabel: CHANNEL_CARD_STATUS_LABELS[status], sentence: NO_VIDEO_SENTENCE, daily: null, reconnectHref: null };
  }

  const hasDaily = Boolean(cardInput.daily?.length);
  const trendPercent = hasDaily && cardInput.daily ? weekOverWeekPercent(cardInput.daily) : null;
  const status = statusOfTrend(trendPercent);
  const leadSentence = hours === null && cardInput.snapshotError ? cardInput.snapshotError : progress.sentence;
  const sentence = [leadSentence, describeTrend(trendPercent)].filter(Boolean).join(" ");
  const daily = hasDaily && cardInput.daily ? summarizeDailyViews(cardInput.daily) : null;

  return { ...shared, status, statusLabel: CHANNEL_CARD_STATUS_LABELS[status], sentence, daily, reconnectHref: null };
}

/**
 * So giữ chân phút 2 của một video với mức chung của kênh bằng chữ.
 * @param min2 - % còn ở phút 2 của video
 * @param channelAverage - % còn ở phút 2 trung bình của kênh
 * @returns "ngang mức chung" khi chênh dưới 5 điểm, "cao hơn/thấp hơn mức chung N điểm" khi từ 5 điểm; null khi thiếu một trong hai số
 */
export function describeMin2Gap(min2: number | null, channelAverage: number | null): string | null {
  if (min2 === null || channelAverage === null) {
    return null;
  }

  const gap = min2 - channelAverage;
  if (Math.abs(gap) < MIN2_GAP_POINTS) {
    return MIN2_SAME_TEXT;
  }

  const direction = gap > 0 ? "cao hơn" : "thấp hơn";

  const points = Math.round(Math.abs(gap));
  const text = `${direction} mức chung ${points} điểm`;

  return text;
}

/**
 * Hướng lệch giữ chân phút 2 của một video so với mức chung của kênh.
 * @param min2 - % còn ở phút 2 của video
 * @param channelAverage - % còn ở phút 2 trung bình của kênh
 * @returns Same khi chênh dưới ngưỡng; Higher/Lower khi từ ngưỡng; null khi thiếu một trong hai số
 */
function describeMin2GapTone(min2: number | null, channelAverage: number | null): Min2GapTone | null {
  if (min2 === null || channelAverage === null) {
    return null;
  }

  const gap = min2 - channelAverage;
  if (Math.abs(gap) < MIN2_GAP_POINTS) {
    return Min2GapTone.Same;
  }

  return gap > 0 ? Min2GapTone.Higher : Min2GapTone.Lower;
}

/**
 * Ngày đăng theo giờ Việt Nam.
 * @param publishAt - giờ đăng dạng ISO; null khi chưa biết
 * @returns "d/m/yyyy", hoặc dấu gạch khi chưa biết
 */
function formatPublishedDate(publishAt: string | null): string {
  if (publishAt === null) {
    return NO_PUBLISH_DATE_LABEL;
  }

  const publishedAt = new Date(publishAt);

  return publishedAt.toLocaleDateString(DATE_LOCALE, { timeZone: VN_TIME_ZONE });
}

/**
 * So hai lượt xem cho thứ tự giảm dần, chưa có số xuống cuối.
 * @param first - lượt xem thứ nhất
 * @param second - lượt xem thứ hai
 * @returns số âm khi `first` đứng trước
 */
function compareViewsDescending(first: number | null, second: number | null): number {
  if (first === second) {
    return 0;
  }

  if (first === null) {
    return 1;
  }

  if (second === null) {
    return -1;
  }

  return second - first;
}

/**
 * Thời điểm đăng để xếp; chưa biết thì coi là cũ nhất.
 * @param publication - bản đăng
 * @returns epoch ms
 */
function publishTimeOf(publication: PublicationInput): number {
  return publication.publishAt === null ? 0 : Date.parse(publication.publishAt);
}

/**
 * Thứ tự dòng trong bảng: lượt xem giảm dần, hoà thì đăng mới trước.
 * @param first - bản đăng thứ nhất
 * @param second - bản đăng thứ hai
 * @returns số âm khi `first` đứng trước
 */
function compareForTable(first: PublicationInput, second: PublicationInput): number {
  const viewsOrder = compareViewsDescending(first.views, second.views);
  if (viewsOrder !== 0) {
    return viewsOrder;
  }

  return publishTimeOf(second) - publishTimeOf(first);
}

/**
 * Bản đăng có lượt xem dương và ngày đăng, đủ điều kiện xét kéo kênh lên/lùi.
 * @param publication - bản đăng
 * @returns true khi có lượt xem lớn hơn 0 và có ngày đăng
 */
function hasViews(publication: PublicationInput): publication is PublicationInput & { views: number } {
  const hasPositiveViews = publication.views !== null && publication.views > 0;

  return hasPositiveViews && publication.publishAt !== null;
}

/** Hai video được gắn nhãn trong một kênh; null khi không có. */
interface HighlightedIds {
  /** Id video kéo kênh lên. */
  bestId: string | null;
  /** Id video kéo kênh lùi. */
  worstId: string | null;
}

/**
 * Chọn video kéo kênh lên/lùi theo quy tắc chung của trang chủ; một video không mang cả hai nhãn.
 * @param sorted - bản đăng của một kênh
 * @param nowMs - bây giờ (epoch ms)
 * @returns id hai video được gắn nhãn
 */
function pickHighlightedIds(sorted: PublicationInput[], nowMs: number): HighlightedIds {
  const measured = sorted.filter(hasViews);
  const best = pickBestVideo(measured);
  const worst = pickWorstVideo(measured, nowMs);
  const bestId = best?.id ?? null;
  const worstId = worst && worst.id !== bestId ? worst.id : null;

  return { bestId, worstId };
}

/**
 * Nhãn của một video.
 * @param id - id video
 * @param highlighted - hai video được gắn nhãn
 * @returns nhãn, hoặc null
 */
function highlightOf(id: string, highlighted: HighlightedIds): VideoHighlight | null {
  if (id === highlighted.bestId) {
    return VideoHighlight.Best;
  }

  return id === highlighted.worstId ? VideoHighlight.Worst : null;
}

/**
 * Đường dẫn trang Truyện lọc việc của chủ kênh theo một kênh.
 * @param channel - khoá kênh
 * @returns đường dẫn
 */
function pendingHrefOf(channel: string): string {
  const query: StoriesQuery = { channel, tab: StoryTab.Mine, view: StoriesView.Table, shelf: ShelfFilter.All, search: "", paused: false };

  return storiesHref(query, {});
}

/**
 * Dựng nhóm video của một kênh: xếp lượt xem giảm dần, gắn nhãn kéo lên/lùi, so giữ chân với mức chung.
 * @param channel - kênh của nhóm
 * @param groupsInput - bản đăng của mọi kênh, mức chung từng kênh và thời điểm hiện tại
 * @returns nhóm chưa lọc
 */
function buildVideoGroup(channel: ChannelRef, groupsInput: VideoGroupsInput): VideoGroup {
  const { publications, channelMin2, nowMs } = groupsInput;
  const channelAverageMin2 = channelMin2[channel.key] ?? null;
  const ofChannel = publications.filter((publication) => publication.channel === channel.key);
  const sorted = ofChannel.sort(compareForTable);
  const highlighted = pickHighlightedIds(sorted, nowMs);
  const rows = sorted.map((publication) => toVideoRow(publication, channelAverageMin2, highlighted));

  return { channel: channel.key, name: channel.name, rows, totalCount: rows.length, pendingHref: pendingHrefOf(channel.key) };
}

/**
 * Đổi một bản đăng thành dòng bảng.
 * @param publication - bản đăng
 * @param channelAverageMin2 - giữ chân phút 2 trung bình của kênh
 * @param highlighted - hai video được gắn nhãn của kênh
 * @returns dòng đã tính xong
 */
function toVideoRow(publication: PublicationInput, channelAverageMin2: number | null, highlighted: HighlightedIds): VideoRowModel {
  const { id, episodeId, title, isShort, views, ctr, min2, insight } = publication;
  const min2Gap = describeMin2Gap(min2, channelAverageMin2);
  const min2GapTone = describeMin2GapTone(min2, channelAverageMin2);
  const publishedLabel = formatPublishedDate(publication.publishAt);
  const highlight = highlightOf(id, highlighted);

  return { id, episodeId, title, isShort, views, ctr, min2, min2Gap, min2GapTone, publishedLabel, insight, highlight };
}

/**
 * Dựng các nhóm video theo kênh đang chạy, mỗi nhóm xếp lượt xem giảm dần.
 * @param groupsInput - kênh, bản đăng, giữ chân trung bình từng kênh và thời điểm hiện tại
 * @returns một nhóm cho mỗi kênh, kể cả kênh chưa có video
 */
export function buildVideoGroups(groupsInput: VideoGroupsInput): VideoGroup[] {
  const groups = groupsInput.channels.map((channel) => buildVideoGroup(channel, groupsInput));

  return groups;
}

/**
 * Lọc nhóm video theo kênh và công tắc Short.
 * @param filterInput - các nhóm, kênh đang chọn và công tắc Short
 * @returns các nhóm đã lọc; `isEmpty` khi có video nhưng không dòng nào khớp
 */
export function filterVideoGroups(filterInput: VideoFilterInput): VideoFilterResult {
  const { groups, channel, withShorts } = filterInput;
  const inChannel = groups.filter((group) => channel === null || group.channel === channel);
  const filtered = inChannel.map((group) => ({ ...group, rows: group.rows.filter((row) => withShorts || !row.isShort) }));
  const hasAnyVideo = filtered.some((group) => group.totalCount > 0);
  const hasMatch = filtered.some((group) => group.rows.length > 0);

  return { groups: filtered, isEmpty: hasAnyVideo && !hasMatch };
}
