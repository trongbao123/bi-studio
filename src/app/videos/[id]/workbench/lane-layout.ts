import { mediaClock, visibleCues } from "@/lib/radio-editor/timeline";
import { SECONDS_PER_MINUTE } from "@/lib/storyboard/constants/storyboard.constant";
import { FALLBACK_SCALE, MAX_AUTOMATIC_SCALE, MIN_AUTOMATIC_SCALE, MIN_BLOCK_WIDTH_PX, NARROW_BLOCK_PX, NEEDLE_LEAD_RATIO, TARGET_CUE_WIDTH_PX, RULER_SPACING_PX, RULER_STEP_SECONDS, TENTH_SCALE, ZOOM_LEVELS } from "./constants/workbench.constant";

/** Phần tử của một làn: có chỉ số nguồn và khoảng thời gian, sắp theo `start`, không chồng lấn. */
export interface LaneItem {
  /** Chỉ số nguồn, dùng làm khoá khối. */
  index: number;
  /** Giây bắt đầu, bao gồm cận trái. */
  start: number;
  /** Giây kết thúc, loại trừ cận phải. */
  end: number;
}

/** Cửa sổ nhìn và mức thu phóng dùng để đặt khối lên làn. */
export interface LaneBlocksInput<T extends LaneItem> {
  /** Phần tử cả làn, sắp theo thời gian. */
  items: readonly T[];
  /** Pixel mỗi giây. */
  scale: number;
  /** Giây đầu cửa sổ nhìn. */
  viewStart: number;
  /** Giây cuối cửa sổ nhìn. */
  viewEnd: number;
  /** Bề rộng tối thiểu của khối, pixel. */
  minWidthPx?: number;
  /** Chỉ số nguồn của phần tử đang chọn. */
  selected: number | undefined;
}

/** Khối đã định vị trên làn, toạ độ tính từ đầu video. */
export interface LaneBlock {
  /** Khoá ổn định theo chỉ số nguồn. */
  key: string;
  /** Vị trí trái, pixel. */
  left: number;
  /** Bề rộng, pixel, không nhỏ hơn mức tối thiểu. */
  width: number;
  /** Phần tử này đang được chọn. */
  selected: boolean;
}

/** Một mốc trên thước thời gian. */
export interface RulerTick {
  /** Giây của mốc. */
  at: number;
  /** Vị trí trái, pixel. */
  left: number;
}

/** Cửa sổ nhìn của thước. */
export interface RulerInput {
  /** Giây đầu cửa sổ nhìn. */
  viewStart: number;
  /** Giây cuối cửa sổ nhìn. */
  viewEnd: number;
  /** Pixel mỗi giây. */
  scale: number;
  /** Tổng thời lượng video, giây. */
  duration: number;
}

/** Trạng thái cuộn trước khi đổi mức thu phóng. */
export interface ZoomInput {
  /** Giây của kim phát. */
  needle: number;
  /** Mức thu phóng cũ, pixel mỗi giây. */
  oldScale: number;
  /** Mức thu phóng mới, pixel mỗi giây. */
  newScale: number;
  /** Vị trí cuộn ngang hiện tại, pixel. */
  scrollLeft: number;
  /** Bề rộng cửa sổ nhìn, pixel. */
  width: number;
}

/** Phần tử cần đặt thành khối. */
interface LaneBlockSource {
  /** Phần tử của làn. */
  item: LaneItem;
  /** Pixel mỗi giây. */
  scale: number;
  /** Bề rộng tối thiểu của khối, pixel. */
  minWidthPx: number;
  /** Chỉ số nguồn của phần tử đang chọn. */
  selected: number | undefined;
}

/**
 * Đặt một phần tử thành khối liền dải.
 *
 * @param source - Phần tử, mức thu phóng, bề rộng tối thiểu và phần tử đang chọn.
 * @returns Khối có `left = start × scale` và bề rộng không nhỏ hơn mức tối thiểu.
 */
function toLaneBlock({ item, scale, minWidthPx, selected }: LaneBlockSource): LaneBlock {
  const { index, start, end } = item;
  const naturalWidth = (end - start) * scale;

  return { key: String(index), left: start * scale, width: Math.max(minWidthPx, naturalWidth), selected: index === selected };
}

/**
 * Đặt các phần tử giao cửa sổ nhìn thành khối liền dải.
 *
 * @param input - Làn, mức thu phóng, cửa sổ nhìn và phần tử đang chọn.
 * @returns Chỉ các khối thấy được; khối ngắn được nới tới bề rộng tối thiểu mà không đổi mốc thật.
 */
export function laneBlocks<T extends LaneItem>({ items, scale, viewStart, viewEnd, minWidthPx = MIN_BLOCK_WIDTH_PX, selected }: LaneBlocksInput<T>): LaneBlock[] {
  const visible = visibleCues({ cues: items, start: viewStart, end: viewEnd });
  const blocks = visible.map((item) => toLaneBlock({ item, scale, minWidthPx, selected }));

  return blocks;
}

/**
 * Tính các mốc thước trong cửa sổ nhìn, thưa dần khi thu nhỏ.
 *
 * @param input - Cửa sổ nhìn, mức thu phóng và thời lượng video.
 * @returns Mốc cách đều bội số của 5 giây, không vượt thời lượng; rỗng khi mức thu phóng không dương.
 */
export function rulerTicks({ viewStart, viewEnd, scale, duration }: RulerInput): RulerTick[] {
  const ticks: RulerTick[] = [];
  if (!(scale > 0)) return ticks;

  const idealSteps = RULER_SPACING_PX / scale / RULER_STEP_SECONDS;
  const interval = Math.max(RULER_STEP_SECONDS, Math.ceil(idealSteps) * RULER_STEP_SECONDS);
  const last = Math.min(viewEnd, duration);
  for (let at = Math.floor(viewStart / interval) * interval; at <= last; at += interval) {
    const left = at * scale;
    ticks.push({ at, left });
  }

  return ticks;
}

/**
 * Tính vị trí cuộn mới sau khi đổi mức thu phóng sao cho kim còn trong cửa sổ.
 *
 * @param input - Kim, mức cũ và mới, vị trí cuộn và bề rộng cửa sổ.
 * @returns Kim đang thấy thì giữ nguyên khoảng cách tới mép trái; không thì đặt kim ở 1/4 cửa sổ. Không âm.
 */
export function zoomKeepingNeedle({ needle, oldScale, newScale, scrollLeft, width }: ZoomInput): number {
  const offset = needle * oldScale - scrollLeft;
  const isNeedleVisible = offset >= 0 && offset <= width;
  const keptOffset = isNeedleVisible ? offset : width * NEEDLE_LEAD_RATIO;
  const next = needle * newScale - keptOffset;

  return Math.max(0, next);
}

/**
 * Ghép mức thu phóng tự tính vào bộ mức cố định.
 *
 * @param automaticScale - Mức tự tính theo độ dài câu ngắn nhất.
 * @returns Bộ mức tăng dần, có đúng một lần mức tự tính.
 */
export function zoomLevelsWith(automaticScale: number): number[] {
  const merged = ZOOM_LEVELS.includes(automaticScale) ? [...ZOOM_LEVELS] : [...ZOOM_LEVELS, automaticScale];

  return merged.sort((left, right) => left - right);
}

/**
 * Lập bảng tra phần tử theo chỉ số nguồn.
 *
 * @param items - Phần tử của làn.
 * @returns Bảng chỉ số nguồn -> phần tử.
 */
export function indexByIndex<T extends LaneItem>(items: readonly T[]): Map<number, T> {
  const entries = items.map((item): [number, T] => [item.index, item]);

  return new Map(entries);
}

/** Câu và thời lượng để chọn mức thu phóng mặc định. */
export interface AutomaticScaleInput {
  /** Các câu của video. */
  cues: readonly LaneItem[];
  /** Tổng thời lượng, giây. */
  duration: number;
}

/**
 * Mức thu phóng mặc định để câu trung bình rộng tối thiểu 64px.
 *
 * @param input - Các câu và thời lượng.
 * @returns Pixel mỗi giây, kẹp trong [6, 24]; 12 khi không có câu hoặc thời lượng không hợp lệ.
 */
export function automaticScaleFor({ cues, duration }: AutomaticScaleInput): number {
  if (cues.length === 0 || !(duration > 0)) return FALLBACK_SCALE;

  const spoken = cues.reduce((total, { start, end }) => total + (end - start), 0);
  const averageSeconds = spoken / cues.length;
  if (!(averageSeconds > 0)) return FALLBACK_SCALE;

  const wanted = Math.ceil(TARGET_CUE_WIDTH_PX / averageSeconds);

  return Math.min(Math.max(wanted, MIN_AUTOMATIC_SCALE), MAX_AUTOMATIC_SCALE);
}

/**
 * Cho biết khối quá hẹp để ghi chữ.
 *
 * @param widthPx - Bề rộng khối, pixel.
 * @returns `true` khi khối chỉ nên hiện số thứ tự.
 */
export function isNarrowBlock(widthPx: number): boolean {
  return widthPx < NARROW_BLOCK_PX;
}

/**
 * Tra đoạn chứa một thời điểm bằng tìm kiếm nhị phân.
 *
 * @param segments - Đoạn sắp theo thời gian, liền dải.
 * @param time - Giây cần tra.
 * @returns Chỉ số nguồn của đoạn có `start <= time < end`; trước đoạn đầu thì đoạn đầu, sau đoạn cuối thì đoạn cuối; `undefined` khi không có đoạn.
 */
export function segmentAt(segments: readonly LaneItem[], time: number): number | undefined {
  if (segments.length === 0) return undefined;

  let low = 0;
  let high = segments.length - 1;
  let found = 0;
  while (low <= high) {
    const midpoint = (low + high) / 2;
    const middle = Math.floor(midpoint);
    if (segments[middle].start <= time) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  return segments[found].index;
}

/**
 * Chữ thời lượng trên khối: giây lẻ dưới một phút, đồng hồ từ một phút.
 *
 * @param seconds - Thời lượng, giây; giá trị không hợp lệ hoặc âm coi là 0.
 * @returns Ví dụ `11.7s` hoặc `1:15`.
 */
export function blockDurationText(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const rounded = Math.round(safe * TENTH_SCALE) / TENTH_SCALE;
  if (rounded >= SECONDS_PER_MINUTE) return mediaClock(rounded);

  const text = `${rounded.toFixed(1)}s`;

  return text;
}
