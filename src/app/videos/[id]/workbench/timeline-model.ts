import { MAX_WAVEFORM_SECONDS, NEEDLE_LEAD_RATIO } from "./constants/workbench.constant";
import { TimelineKeyAction } from "./enums/TimelineKeyAction.enum";
import type { LaneItem } from "./lane-layout";
import { mediaClock } from "@/lib/radio-editor/timeline";

/** Phần trăm đầy đủ. */
const FULL_PERCENT = 100;

/** Bước nhảy đoạn: -1 lùi, 1 tiến. */
export type SegmentDirection = -1 | 1;

/** Đoạn đang đứng và hướng cần đi. */
export interface AdjacentSegmentInput {
  /** Đoạn theo thứ tự thời gian. */
  segments: readonly LaneItem[];
  /** Chỉ số đoạn đang chọn, undefined khi chưa chọn. */
  currentIndex: number | undefined;
  /** Hướng đi. */
  direction: SegmentDirection;
}

/** Khối thu nhỏ trên thanh Toàn video. */
export interface OverviewBlock {
  /** Chỉ số đoạn. */
  index: number;
  /** Vị trí trái, phần trăm của thời lượng. */
  leftPct: number;
  /** Bề rộng, phần trăm của thời lượng. */
  widthPct: number;
}

/** Khung cửa sổ nhìn trên thanh Toàn video. */
export interface OverviewViewport {
  /** Vị trí trái, phần trăm. */
  leftPct: number;
  /** Bề rộng, phần trăm. */
  widthPct: number;
}

/** Cửa sổ nhìn của timeline đang cuộn. */
export interface ViewportInput {
  /** Vị trí cuộn ngang, pixel. */
  scrollLeft: number;
  /** Bề rộng cửa sổ, pixel. */
  width: number;
  /** Pixel mỗi giây. */
  scale: number;
  /** Tổng thời lượng, giây. */
  duration: number;
}

/** Tỉ lệ bấm trên thanh Toàn video. */
export interface OverviewSeekInput {
  /** Vị trí bấm, 0–1 theo bề rộng thanh. */
  ratio: number;
  /** Tổng thời lượng, giây. */
  duration: number;
}

/** Kim phát và cửa sổ cuộn. */
export interface FollowScrollInput {
  /** Vị trí kim, pixel tính từ đầu video. */
  needleX: number;
  /** Vị trí cuộn ngang hiện tại, pixel. */
  scrollLeft: number;
  /** Bề rộng cửa sổ, pixel. */
  width: number;
}

/** Con trỏ trên làn. */
export interface PointerInput {
  /** Toạ độ ngang của con trỏ trên màn hình. */
  pointerX: number;
  /** Mép trái của làn trên màn hình (đã tính phần cuộn). */
  laneLeft: number;
  /** Pixel mỗi giây. */
  scale: number;
}

/** Bước đổi mức thu phóng. */
export interface ScaleStepInput {
  /** Các mức, tăng dần. */
  levels: readonly number[];
  /** Mức hiện tại. */
  scale: number;
  /** Hướng: 1 phóng to, -1 thu nhỏ. */
  direction: SegmentDirection;
}

/** Tóm tắt timeline. */
export interface TimelineSummaryInput {
  /** Số đoạn. */
  segmentCount: number;
  /** Tổng thời lượng, giây. */
  duration: number;
}

/**
 * Đoạn kế bên đoạn đang chọn.
 *
 * @param input - Các đoạn, đoạn đang chọn và hướng.
 * @returns Chỉ số đoạn kế bên, giữ nguyên ở biên; đoạn đầu khi chưa chọn; undefined khi không có đoạn.
 */
export function adjacentSegmentIndex({ segments, currentIndex, direction }: AdjacentSegmentInput): number | undefined {
  if (segments.length === 0) return undefined;

  const position = segments.findIndex((segment) => segment.index === currentIndex);
  if (position < 0) return segments[0].index;

  const target = Math.min(Math.max(position + direction, 0), segments.length - 1);

  return segments[target].index;
}

/**
 * Khối thu nhỏ của thanh Toàn video.
 *
 * @param segments - Các đoạn.
 * @param duration - Tổng thời lượng, giây.
 * @returns Khối theo phần trăm thời lượng; rỗng khi thời lượng không dương.
 */
export function overviewBlocks(segments: readonly LaneItem[], duration: number): OverviewBlock[] {
  if (!(duration > 0)) return [];

  return segments.map(({ index, start, end }) => ({ index, leftPct: (start / duration) * FULL_PERCENT, widthPct: ((end - start) / duration) * FULL_PERCENT }));
}

/**
 * Khung cửa sổ đang nhìn trên thanh Toàn video.
 *
 * @param input - Cuộn, bề rộng, mức thu phóng và thời lượng.
 * @returns Khung theo phần trăm, kẹp trong 0–100; phủ hết khi thời lượng không dương.
 */
export function overviewViewport({ scrollLeft, width, scale, duration }: ViewportInput): OverviewViewport {
  if (!(duration > 0) || !(scale > 0)) return { leftPct: 0, widthPct: FULL_PERCENT };

  const total = duration * scale;
  const leftShare = scrollLeft / total;
  const widthShare = width / total;
  const leftPct = Math.min(Math.max(leftShare * FULL_PERCENT, 0), FULL_PERCENT);
  const widthPct = Math.min(widthShare * FULL_PERCENT, FULL_PERCENT - leftPct);

  return { leftPct, widthPct };
}

/**
 * Thời điểm ứng với chỗ bấm trên thanh Toàn video.
 *
 * @param input - Tỉ lệ bấm và thời lượng.
 * @returns Giây trong [0, thời lượng].
 */
export function overviewSeekTime({ ratio, duration }: OverviewSeekInput): number {
  const clamped = Math.min(Math.max(ratio, 0), 1);

  return clamped * duration;
}

/**
 * Việc ứng với phím bấm trong timeline.
 *
 * @param key - Giá trị `KeyboardEvent.key`.
 * @returns Việc cần làm; null với phím không dùng.
 */
export function timelineKeyAction(key: string): TimelineKeyAction | null {
  if (key === "ArrowLeft") return TimelineKeyAction.PreviousSegment;
  if (key === "ArrowRight") return TimelineKeyAction.NextSegment;
  if (key === " ") return TimelineKeyAction.TogglePlay;

  return null;
}

/**
 * Vị trí cuộn mới để kim phát còn trong cửa sổ khi đang phát.
 *
 * @param input - Kim, cuộn hiện tại và bề rộng cửa sổ.
 * @returns Vị trí cuộn đặt kim ở 1/4 cửa sổ khi kim ra ngoài; null khi kim còn trong cửa sổ.
 */
export function followScrollLeft({ needleX, scrollLeft, width }: FollowScrollInput): number | null {
  const isVisible = needleX >= scrollLeft && needleX < scrollLeft + width;
  if (isVisible) return null;

  const leadOffset = width * NEEDLE_LEAD_RATIO;

  return Math.max(0, needleX - leadOffset);
}

/**
 * Giây ứng với chỗ con trỏ trên làn.
 *
 * @param input - Con trỏ, mép làn và mức thu phóng.
 * @returns Giây không âm; 0 khi mức thu phóng không dương.
 */
export function timeAtPointer({ pointerX, laneLeft, scale }: PointerInput): number {
  if (!(scale > 0)) return 0;

  const seconds = (pointerX - laneLeft) / scale;

  return Math.max(0, seconds);
}

/**
 * Mức thu phóng kế tiếp.
 *
 * @param input - Các mức, mức hiện tại và hướng.
 * @returns Mức liền kề theo hướng; giữ nguyên ở biên.
 */
export function steppedScale({ levels, scale, direction }: ScaleStepInput): number {
  const candidates = direction === 1 ? levels.filter((level) => level > scale) : levels.filter((level) => level < scale);
  if (candidates.length === 0) return scale;

  return direction === 1 ? candidates[0] : candidates[candidates.length - 1];
}

/**
 * Cho biết bản dựng đủ ngắn để đo dạng sóng trên trình duyệt.
 *
 * @param duration - Tổng thời lượng, giây.
 * @returns `true` khi 0 < thời lượng ≤ 900 s.
 */
export function canMeasureWaveform(duration: number): boolean {
  return duration > 0 && duration <= MAX_WAVEFORM_SECONDS;
}

/**
 * Nhãn mức thu phóng.
 *
 * @param scale - Pixel mỗi giây.
 * @returns Ví dụ `12 px/giây`.
 */
export function scaleText(scale: number): string {
  return `${scale} px/giây`;
}

/**
 * Tóm tắt số đoạn và thời lượng.
 *
 * @param input - Số đoạn và thời lượng.
 * @returns Ví dụ `22 đoạn · 1:30:04`; chỉ số đoạn khi thời lượng 0.
 */
export function timelineSummary({ segmentCount, duration }: TimelineSummaryInput): string {
  const count = `${segmentCount} đoạn`;
  if (!(duration > 0)) return count;

  const clock = mediaClock(duration);

  return `${count} · ${clock}`;
}
