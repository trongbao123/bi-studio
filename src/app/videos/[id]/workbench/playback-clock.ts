import { CLOCK_INTERVAL_MS } from "./constants/workbench.constant";
import { segmentAt, type LaneItem } from "./lane-layout";

/** Kim phát và đoạn đang chọn. */
export interface FollowInput {
  /** Đoạn đang chọn, undefined khi chưa chọn. */
  previousIndex: number | undefined;
  /** Giây hiện tại của kim. */
  time: number;
  /** Đoạn theo thứ tự thời gian. */
  segments: readonly LaneItem[];
  /** Media đang phát. */
  playing: boolean;
}

/** Thời lượng và vị trí cần kẹp. */
export interface SeekInput {
  /** Giây muốn tới. */
  time: number;
  /** Tổng thời lượng, giây. */
  duration: number;
}

/** Hai lần đọc đồng hồ hệ thống. */
export interface ClockTicks {
  /** Mili giây của lần cập nhật đồng hồ trước. */
  lastMs: number;
  /** Mili giây hiện tại. */
  nowMs: number;
}

/** Media chỉ có bản thu và đoạn đang nghe. */
export interface AudioSegmentState {
  /** Có video đầy đủ để phát. */
  hasVideo: boolean;
  /** Đoạn đang chọn, undefined khi chưa chọn. */
  segment: LaneItem | undefined;
  /** Giây hiện tại của media. */
  currentTime: number;
  /** Media đang dừng. */
  paused: boolean;
}

/**
 * Chọn đoạn mà lựa chọn phải đi theo khi kim phát đổi đoạn.
 *
 * @param input - Đoạn đang chọn, kim, các đoạn và trạng thái phát.
 * @returns Đoạn mới chỉ khi đang phát và kim đã sang đoạn khác; tua tay lúc dừng không đổi đoạn chọn.
 */
export function nextFollow({ previousIndex, time, segments, playing }: FollowInput): number | undefined {
  if (!playing) return undefined;

  const current = segmentAt(segments, time);
  if (current === undefined || current === previousIndex) return undefined;

  return current;
}

/**
 * Kẹp vị trí tua vào khoảng hợp lệ của media.
 *
 * @param input - Giây muốn tới và tổng thời lượng.
 * @returns Giây trong [0, thời lượng]; giá trị không hợp lệ hoặc thời lượng không dương cho 0.
 */
export function clampSeek({ time, duration }: SeekInput): number {
  const isUsable = Number.isFinite(time) && Number.isFinite(duration) && duration > 0;
  if (!isUsable) return 0;

  return Math.min(Math.max(0, time), duration);
}

/**
 * Cho biết đã đến lúc cập nhật đồng hồ hiển thị.
 *
 * @param ticks - Lần cập nhật trước và hiện tại.
 * @returns `true` khi đã qua đủ khoảng tối thiểu hoặc đồng hồ hệ thống lùi.
 */
export function isClockDue({ lastMs, nowMs }: ClockTicks): boolean {
  const elapsed = nowMs - lastMs;
  const isBackward = elapsed < 0;

  return isBackward || elapsed >= CLOCK_INTERVAL_MS;
}

/**
 * Cho biết media chỉ-audio đã nghe hết đoạn đang chọn và phải dừng.
 *
 * @param state - Nguồn media, đoạn đang chọn, vị trí và trạng thái dừng.
 * @returns `true` khi không có video, đang phát và kim đã chạm hoặc vượt cuối đoạn.
 */
export function isAudioSegmentFinished({ hasVideo, segment, currentTime, paused }: AudioSegmentState): boolean {
  const isListening = !hasVideo && !paused;
  if (!isListening || segment === undefined) return false;

  return currentTime >= segment.end;
}
