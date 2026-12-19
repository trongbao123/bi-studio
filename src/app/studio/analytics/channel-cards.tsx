import type { CSSProperties } from "react";
import Link from "next/link";
import { GoalBar } from "@/components/ui/goal-bar";
import { CHART_SIZE } from "./constants/channel-page.constant";
import { ChannelCardStatus } from "./enums/ChannelCardStatus.enum";
import type { ChannelCardModel, DailySummary } from "./channel-page-view";

/** Định dạng số kiểu Việt Nam. */
const LOCALE = "vi-VN";

/** Độ đậm của vùng tô dưới đường biểu đồ. */
const AREA_OPACITY = 0.14;

/** Độ dày nét của đường biểu đồ, tính bằng điểm ảnh màn hình. */
const LINE_WIDTH = 2.5;

/** Chữ nút cấp lại quyền. */
const RECONNECT_LABEL = "Kết nối lại YouTube";

/** Chữ giải thích khi chưa có số theo ngày của kênh. */
const NO_DAILY_TITLE = "Chưa có số lượt xem theo ngày của kênh này.";

/** Giải thích vì sao chưa có số theo ngày. */
const NO_DAILY_HINT = "Số liệu theo ngày được lưu mỗi sáng, lượt lưu tới sẽ có biểu đồ ở đây.";

/** Dòng chú thích mỗi điểm của biểu đồ là gì. */
const CHART_CAPTION = "Mỗi điểm là lượt xem của cả kênh trong một ngày (gồm cả video ngắn).";

/** Class chip trạng thái của thẻ. */
const STATUS_CHIP_CLASS = "rounded-lg bg-panel-2 px-2.5 py-0.5 text-sm font-semibold";

/**
 * Số nguyên theo định dạng vi-VN.
 * @param value - số cần hiện
 * @returns chữ hiển thị
 */
function formatCount(value: number): string {
  return value.toLocaleString(LOCALE);
}

/**
 * Kiểu đặt một mốc trục dọc: cạnh trên theo phần trăm và dịch lên cùng phần trăm đó.
 * @param tick - giá trị mốc
 * @param axisTop - đỉnh trục
 * @returns style vị trí
 */
function yTickStyle(tick: number, axisTop: number): CSSProperties {
  const topPercent = tickTopPercent(tick, axisTop);

  return { top: `${topPercent}%`, transform: `translateY(-${topPercent}%)` };
}

/**
 * Kiểu đặt một nhãn ngày trên trục ngang: cạnh trái theo phần trăm và dịch trái cùng phần trăm đó.
 * @param x - vị trí ngang (%)
 * @returns style vị trí
 */
function xLabelStyle(x: number): CSSProperties {
  return { left: `${x}%`, transform: `translateX(-${x}%)` };
}

/**
 * Vị trí dọc (từ trên xuống, %) của một mốc trên trục dọc.
 * @param tick - giá trị mốc
 * @param axisTop - đỉnh trục
 * @returns 0 là đỉnh, 100 là đáy
 */
function tickTopPercent(tick: number, axisTop: number): number {
  const heightRatio = tick / axisTop;

  return CHART_SIZE - heightRatio * CHART_SIZE;
}

/**
 * Chuỗi toạ độ cho polyline/polygon của SVG.
 * @param summary - dữ liệu biểu đồ
 * @returns các cặp "x,y" cách nhau bằng dấu cách
 */
function polylinePoints(summary: DailySummary): string {
  const pairs = summary.points.map((point) => `${point.x},${point.y}`);

  return pairs.join(" ");
}

/**
 * Biểu đồ vùng lượt xem theo ngày của cả kênh: trục dọc 3 mốc, trục ngang tối đa 5 ngày, tổng và chú thích.
 * @param props - tên kênh và dữ liệu đã tính
 * @returns biểu đồ SVG tĩnh
 */
export function DailyViewsChart({ name, summary }: { name: string; summary: DailySummary }) {
  const dayCount = summary.points.length;
  const totalText = formatCount(summary.total);
  const linePoints = polylinePoints(summary);
  const areaPoints = `0,${CHART_SIZE} ${linePoints} ${CHART_SIZE},${CHART_SIZE}`;
  const yTickMarks = summary.yTicks.map((tick) => ({ tick, style: yTickStyle(tick, summary.axisTop) }));
  const xLabelMarks = summary.xLabels.map((label) => ({ text: label.text, style: xLabelStyle(label.x) }));
  const ariaLabel = `Lượt xem mỗi ngày của ${name} trong ${dayCount} ngày qua, tổng ${totalText}`;

  return (
    <figure className="mt-4">
      <p className="tabular text-sm font-semibold">Tổng {dayCount} ngày: {totalText} lượt xem</p>
      <div className="mt-2 grid grid-cols-[3.5rem_minmax(0,1fr)] gap-2">
        <div className="relative h-40 text-sm text-muted">
          {yTickMarks.map((mark) => (
            <span key={`tick-${mark.tick}`} className="tabular absolute right-0" style={mark.style}>{formatCount(mark.tick)}</span>
          ))}
        </div>
        <div>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={ariaLabel} className="h-40 w-full border-b border-l border-border text-accent-2">
            <polygon fill="currentColor" fillOpacity={AREA_OPACITY} points={areaPoints} />
            <polyline fill="none" stroke="currentColor" strokeWidth={LINE_WIDTH} vectorEffect="non-scaling-stroke" strokeLinejoin="round" points={linePoints} />
          </svg>
          <div className="relative mt-1 h-6 text-sm text-muted">
            {xLabelMarks.map((mark) => (
              <span key={`label-${mark.text}`} className="tabular absolute" style={mark.style}>{mark.text}</span>
            ))}
          </div>
        </div>
      </div>
      <figcaption className="mt-1 text-sm text-muted">{CHART_CAPTION}</figcaption>
    </figure>
  );
}

/**
 * Hộp giải thích khi chưa có số theo ngày của kênh.
 * @returns hộp giải thích
 */
function NoDailyViewsNote() {
  return (
    <div className="mt-4 rounded-lg bg-panel-2 p-4">
      <p className="text-base font-semibold">{NO_DAILY_TITLE}</p>
      <p className="mt-1 text-sm text-muted">{NO_DAILY_HINT}</p>
    </div>
  );
}

/**
 * Hộp thay hai thanh khi kênh mất kết nối: một câu giải thích và đúng một nút cấp lại quyền.
 * @param props - câu giải thích và đường dẫn kết nối
 * @returns hộp mất kết nối
 */
function ReconnectNote({ sentence, href }: { sentence: string; href: string }) {
  return (
    <div className="mt-3 rounded-lg bg-warn-bg p-4">
      <p className="text-base font-semibold">{sentence}</p>
      <Link href={href} prefetch={false} className="btn-solid mt-3">{RECONNECT_LABEL}</Link>
    </div>
  );
}

/**
 * Thân thẻ khi kênh còn kết nối: câu nhận xét, hai thanh tới mốc và biểu đồ (hoặc lời giải thích khi thiếu số theo ngày).
 * @param props - thẻ đã tính
 * @returns thân thẻ
 */
function ProgressBody({ card }: { card: ChannelCardModel }) {
  const hasNoVideo = card.status === ChannelCardStatus.NoVideo;
  const chart = card.daily ? <DailyViewsChart name={card.name} summary={card.daily} /> : <NoDailyViewsNote />;

  return (
    <>
      <p className="mt-2 text-base">{card.sentence}</p>
      <div className="mt-3">
        <GoalBar label="Giờ xem" percent={card.hoursPercent} value={card.hours} goal={card.goalHours} unit="giờ" />
        <GoalBar label="Người đăng ký" percent={card.subsPercent} value={card.subs} goal={card.goalSubs} />
      </div>
      {hasNoVideo ? null : chart}
    </>
  );
}

/**
 * Thẻ một kênh.
 * @param props - thẻ đã tính
 * @returns thẻ kênh
 */
function ChannelCard({ card }: { card: ChannelCardModel }) {
  const body = card.reconnectHref ? <ReconnectNote sentence={card.sentence} href={card.reconnectHref} /> : <ProgressBody card={card} />;

  return (
    <article aria-label={card.name} className="rounded-[14px] border border-border bg-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold">{card.name}</h2>
        <span className={STATUS_CHIP_CLASS}>{card.statusLabel}</span>
      </div>
      {body}
    </article>
  );
}

/**
 * Hai thẻ kênh đầu trang: mỗi kênh tự đứng độc lập, lỗi một kênh không làm trống kênh kia.
 * @param props - các thẻ đã tính
 * @returns khối thẻ kênh
 */
export function ChannelCardsView({ cards }: { cards: ChannelCardModel[] }) {
  return (
    <section aria-label="Hai kênh của bạn" className="grid gap-4 lg:grid-cols-2">
      {cards.map((card) => <ChannelCard key={`card-${card.key}`} card={card} />)}
    </section>
  );
}
