import { assetUrl } from "@/lib/asset-url";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import {
  FULL_PERCENT, NARRATION_FILE, PLAY_SEGMENT_LOCKED_REASON, STAGE_EMPTY_TITLE, STAGE_FAILED_HINT, STAGE_FAILED_TITLE,
} from "./constants/workbench.constant";
import { StageKind } from "./enums/StageKind.enum";
import type { WorkbenchSegment } from "./workbench-tracks";

/** Dữ kiện chọn trạng thái khung trình phát. */
export interface StageStateInput {
  /** Video đã có bản dựng để phát. */
  hasPlayer: boolean;
  /** Trình duyệt báo không mở được video. */
  hasFailed: boolean;
  /** Lý do chưa có video, lấy từ hộp Việc. */
  emptyText: string;
}

/** Nội dung khung trình phát. */
export interface StageState {
  /** Loại trạng thái. */
  kind: StageKind;
  /** Tiêu đề, rỗng khi đang phát. */
  title: string;
  /** Câu hướng dẫn, rỗng khi đang phát. */
  hint: string;
}

/** Một vạch QC trên thanh tua. */
export interface MarkerInput {
  /** Giây của vạch trên bản xuất. */
  at: number;
  /** Tổng thời lượng media, giây. */
  duration: number;
}

/** Vị trí phát và thời lượng. */
export interface ScrubInput {
  /** Giây hiện tại. */
  time: number;
  /** Tổng thời lượng, giây. */
  duration: number;
}

/** Điều kiện cho nút Phát đoạn này. */
export interface PlaySegmentInput {
  /** Có video đầy đủ để phát. */
  hasVideo: boolean;
  /** Đoạn có mốc giờ thật. */
  hasTimecode: boolean;
}

/** Nút Phát đoạn này mở hay khoá. */
export interface PlaySegmentAvailability {
  /** Bấm được. */
  isEnabled: boolean;
  /** Lý do khoá, null khi mở. */
  reason: string | null;
}

/** Bản thu giọng của video. */
export interface NarrationSource {
  /** Video. */
  videoId: number;
  /** Các file của Release hiện tại. */
  assets: Readonly<Record<string, number>>;
}

/**
 * Chọn nội dung khung trình phát.
 *
 * @param input - Có video, có lỗi mở video và lý do chưa có video.
 * @returns Đang phát, chưa có video (kèm lý do của hộp Việc) hoặc không mở được video (kèm hướng dẫn).
 */
export function describeStage({ hasPlayer, hasFailed, emptyText }: StageStateInput): StageState {
  if (!hasPlayer) return { kind: StageKind.Empty, title: STAGE_EMPTY_TITLE, hint: emptyText };
  if (hasFailed) return { kind: StageKind.Failed, title: STAGE_FAILED_TITLE, hint: STAGE_FAILED_HINT };

  return { kind: StageKind.Playing, title: "", hint: "" };
}

/**
 * Nhãn đoạn trên khung trình phát.
 *
 * @param segment - Đoạn đang chọn.
 * @returns "Đoạn N · nhãn"; null khi chưa chọn đoạn.
 */
export function stageTag(segment: WorkbenchSegment | undefined): string | null {
  if (segment === undefined) return null;

  const tag = `Đoạn ${segment.index + 1} · ${segment.label}`;

  return tag;
}

/**
 * Vị trí vạch QC trên thanh tua.
 *
 * @param input - Giây của vạch và thời lượng media.
 * @returns Phần trăm trong [0, 100]; 0 khi thời lượng không dương.
 */
export function markerPercent({ at, duration }: MarkerInput): number {
  if (!(duration > 0)) return 0;

  const percent = (at / duration) * FULL_PERCENT;

  return Math.min(Math.max(percent, 0), FULL_PERCENT);
}

/**
 * Phần đã phát trên thanh tua.
 *
 * @param input - Giây hiện tại và thời lượng.
 * @returns Phần trăm trong [0, 100]; 0 khi thời lượng không dương.
 */
export function scrubPercent({ time, duration }: ScrubInput): number {
  return markerPercent({ at: time, duration });
}

/**
 * Điều kiện cho nút Phát đoạn này.
 *
 * @param input - Có video và đoạn có mốc giờ.
 * @returns Mở khi có cả hai, không thì khoá kèm lý do.
 */
export function playSegmentAvailability({ hasVideo, hasTimecode }: PlaySegmentInput): PlaySegmentAvailability {
  if (hasVideo && hasTimecode) return { isEnabled: true, reason: null };

  return { isEnabled: false, reason: PLAY_SEGMENT_LOCKED_REASON };
}

/**
 * Tiến độ ảnh cảnh: số đoạn đã xong trên tổng số đoạn.
 *
 * @param segments - Các đoạn.
 * @returns Ví dụ "13/22"; rỗng khi chưa có đoạn.
 */
export function sceneProgressText(segments: readonly WorkbenchSegment[]): string {
  if (segments.length === 0) return "";

  const done = segments.filter((segment) => segment.state === SegmentState.Done);

  return `${done.length}/${segments.length}`;
}

/** Phần chữ của một câu. */
interface WordSource {
  /** Chữ của câu. */
  text: string;
}

/**
 * Đếm từ của kịch bản theo khoảng trắng.
 *
 * @param cues - Các câu.
 * @returns Tổng số từ.
 */
export function countScriptWords(cues: readonly WordSource[]): number {
  return cues.reduce((total, { text }) => total + text.split(/\s+/u).filter(Boolean).length, 0);
}

/**
 * Đường nghe bản thu giọng của video.
 *
 * @param source - Video và các file của Release.
 * @returns Đường phát `narration.m4a`; null khi chưa có bản thu.
 */
export function narrationUrlOf({ videoId, assets }: NarrationSource): string | null {
  const version = assets[NARRATION_FILE];
  if (!version) return null;

  return assetUrl(videoId, NARRATION_FILE, version);
}
