import { weekOverWeekPercent } from "@/app/studio/analytics/channel-page-view";
import type { ChannelHealth } from "@/lib/channel-health";
import { describePublishAt } from "@/lib/home-schedule";
import type { ChannelMonetization } from "@/lib/monetization-snapshot";
import { describeChannelProgress } from "@/lib/story-flow/today";
import { ANALYTICS_HREF, SPARK_HEIGHT, SPARK_WIDTH } from "./constants/home.constant";
import { DeltaUnit } from "./enums/DeltaUnit.enum";
import { KpiMetric } from "./enums/KpiMetric.enum";
import type { KpiTone } from "./enums/KpiTone.enum";
import { formatInt, formatPercentInt, formatPercentOneDecimal } from "./format";
import { kpiDelta, kpiTone, type KpiDelta } from "./kpi";
import { buildSparkline, type Sparkline } from "./sparkline";

/** Video vừa đăng của kênh. */
export interface LastPublished {
  /** Số chương. */
  chapterNo: number;
  /** Tên chương. */
  title: string;
  /** Lượt xem; null khi chưa có. */
  views: number | null;
  /** Chữ ô thumbnail. */
  thumbText: string;
}

/** Dữ liệu một thẻ kênh. */
export interface ChannelCardSource {
  /** Khoá kênh. */
  key: string;
  /** Tên kênh. */
  name: string;
  /** Kênh cần cấp lại quyền. */
  isReconnect: boolean;
  /** Số liệu kiếm tiền đã đồng bộ; undefined khi chưa có. */
  monetization: Pick<ChannelMonetization, "progress" | "daily" | "subscribers" | "reconnect" | "error"> | undefined;
  /** CTR và giữ chân của kênh. */
  health: ChannelHealth;
  /** Giờ hẹn đăng sắp tới; null khi chưa hẹn. */
  nextPublishAt: Date | null;
  /** Video vừa đăng; null khi chưa đăng video nào. */
  lastPublished: LastPublished | null;
  /** Mốc số người đăng ký. */
  goalSubs: number;
}

/** Thẻ kênh đã tính xong. */
export interface ChannelCardModel {
  /** Khoá kênh. */
  key: string;
  /** Tên kênh. */
  name: string;
  /** Có số liệu theo ngày hoặc số đo video. */
  hasData: boolean;
  /** Lượt xem 28 ngày đã định dạng. */
  viewsText: string;
  /** Độ chênh theo tuần; null khi thiếu. */
  weekDelta: KpiDelta | null;
  /** Đường sparkline; null khi chưa đủ điểm. */
  spark: Sparkline | null;
  /** CTR đã định dạng. */
  ctrText: string;
  /** Màu CTR. */
  ctrTone: KpiTone;
  /** Giữ chân phút 2 đã định dạng. */
  min2Text: string;
  /** Màu giữ chân. */
  min2Tone: KpiTone;
  /** Phần trăm thanh giờ xem. */
  hoursPercent: number;
  /** Chữ "giờ xem / mốc". */
  hoursText: string;
  /** Phần trăm thanh đăng ký. */
  subsPercent: number;
  /** Chữ "đăng ký / mốc". */
  subsText: string;
  /** Chữ video kế tiếp. */
  nextText: string;
  /** Video vừa đăng; null khi chưa đăng. */
  last: { chapterNo: number; title: string; viewsText: string; thumbText: string } | null;
  /** Link cấp lại quyền; null khi không cần. */
  reconnectHref: string | null;
}

/**
 * Tổng lượt xem các ngày.
 * @param daily - lượt xem theo ngày
 * @returns tổng; null khi chưa có ngày nào
 */
function sumViews(daily: { views: number }[] | null | undefined): number | null {
  if (!daily || daily.length === 0) {
    return null;
  }

  return daily.reduce((sum, point) => sum + point.views, 0);
}

/**
 * Chữ "đã có / mốc"; thiếu số đã có thì chỉ hiện dấu gạch.
 * @param reached - số đã có; null khi chưa có
 * @param goal - mốc
 * @returns chữ tiến độ
 */
function progressText(reached: number | null, goal: number): string {
  if (reached === null) {
    return formatInt(null);
  }

  const text = `${formatInt(reached)} / ${formatInt(goal)}`;

  return text;
}

/**
 * Thẻ kênh: lượt xem 28 ngày, sparkline, CTR, giữ chân, thanh tới mốc kiếm tiền, video kế tiếp và vừa đăng.
 * @param source - dữ liệu kênh
 * @param now - bây giờ
 * @returns thẻ đã tính xong
 */
export function buildChannelCard(source: ChannelCardSource, now: Date): ChannelCardModel {
  const { monetization, health } = source;
  const daily = monetization?.daily ?? null;
  const totalViews = sumViews(daily);
  const hours = monetization?.progress?.hours ?? null;
  const goalHours = monetization?.progress?.goalHours ?? 0;
  const subs = monetization?.subscribers ?? null;
  const progress = describeChannelProgress({ hours, goalHours, subs, goalSubs: source.goalSubs });
  const weekPercent = daily ? weekOverWeekPercent(daily) : null;
  const hasData = totalViews !== null || health.views !== null;
  const last = source.lastPublished;
  const nextText = describePublishAt(source.nextPublishAt, now);

  const model: ChannelCardModel = {
    key: source.key, name: source.name, hasData, viewsText: formatInt(totalViews), weekDelta: kpiDelta(weekPercent, DeltaUnit.Percent),
    spark: buildSparkline(daily, SPARK_WIDTH, SPARK_HEIGHT), ctrText: formatPercentOneDecimal(health.ctr), ctrTone: kpiTone(KpiMetric.Ctr, health.ctr),
    min2Text: formatPercentInt(health.min2), min2Tone: kpiTone(KpiMetric.Retention, health.min2), hoursPercent: progress.hoursPercent,
    hoursText: progressText(hours, goalHours), subsPercent: progress.subsPercent, subsText: progressText(subs, source.goalSubs),
    nextText, last: last ? { chapterNo: last.chapterNo, title: last.title, viewsText: formatInt(last.views), thumbText: last.thumbText } : null,
    reconnectHref: source.isReconnect ? ANALYTICS_HREF : null,
  };

  return model;
}
