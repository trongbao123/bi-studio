import { mediaClock } from "@/lib/radio-editor/timeline";
import { NO_TIMECODE_TEXT, NOTE_LOCKED_BY_STATE, NOTE_LOCKED_BY_TIMECODE, SEGMENT_RETELL_TEXT } from "./constants/workbench.constant";
import { InspectorTab } from "./enums/InspectorTab.enum";
import { blockDurationText } from "./lane-layout";
import type { WorkbenchCue, WorkbenchSegment } from "./workbench-tracks";

/** Số đoạn của video. */
export interface DefaultTabInput {
  /** Số đoạn. */
  segmentCount: number;
}

/** Đoạn và các câu của video. */
export interface SegmentHeaderInput {
  /** Đoạn đang chọn. */
  segment: WorkbenchSegment;
  /** Mọi câu của video. */
  cues: readonly WorkbenchCue[];
}

/** Đầu thẻ đoạn đang chọn. */
export interface SegmentHeader {
  /** "Đoạn N · nhãn". */
  title: string;
  /** Khoảng giờ và thời lượng, hoặc "Chưa có mốc giờ". */
  range: string;
  /** Chip cần đọc lại, null khi không cần. */
  retellText: string | null;
}

/** Điều kiện ghi chú đoạn. */
export interface NoteInput {
  /** Video đang ở trạng thái Trả về được. */
  canReturn: boolean;
  /** Đoạn có mốc giờ thật. */
  hasTimecode: boolean;
}

/** Ô ghi chú mở hay khoá. */
export interface NoteAvailability {
  /** Gõ ghi chú được. */
  isEnabled: boolean;
  /** Lý do khoá, null khi mở. */
  reason: string | null;
}

/**
 * Tab mở sẵn của cột chi tiết.
 *
 * @param input - Số đoạn.
 * @returns Đoạn đang chọn khi có đoạn; Cả video khi không có đoạn nào.
 */
export function defaultInspectorTab({ segmentCount }: DefaultTabInput): InspectorTab {
  return segmentCount > 0 ? InspectorTab.Segment : InspectorTab.Video;
}

/**
 * Đầu thẻ đoạn đang chọn.
 *
 * @param input - Đoạn đang chọn và các câu của video.
 * @returns Tiêu đề, khoảng giờ và chip cần đọc lại của đúng đoạn này.
 */
export function segmentHeader({ segment, cues }: SegmentHeaderInput): SegmentHeader {
  const title = `Đoạn ${segment.index + 1} · ${segment.label}`;
  const retellCues = cues.filter((cue) => cue.segmentIndex === segment.index && cue.needsTts);
  const retellText = retellCount(retellCues.length, segment.needsTts);
  if (!segment.hasTimecode) return { title, range: NO_TIMECODE_TEXT, retellText };

  const duration = blockDurationText(segment.end - segment.start);
  const range = `${mediaClock(segment.start)} – ${mediaClock(segment.end)} · ${duration}`;

  return { title, range, retellText };
}

/**
 * Chữ chip cần đọc lại.
 *
 * @param cueCount - Số câu cần đọc lại của đoạn.
 * @param isSegmentFlagged - Đoạn bị đánh dấu cần đọc lại.
 * @returns Chữ chip, null khi không cần.
 */
function retellCount(cueCount: number, isSegmentFlagged: boolean): string | null {
  if (cueCount > 0) return `${cueCount} câu cần đọc lại`;

  return isSegmentFlagged ? SEGMENT_RETELL_TEXT : null;
}

/**
 * Điều kiện gõ ghi chú cho đoạn.
 *
 * @param input - Video Trả về được và đoạn có mốc giờ.
 * @returns Mở khi có cả hai; không thì khoá kèm lý do.
 */
export function noteAvailability({ canReturn, hasTimecode }: NoteInput): NoteAvailability {
  if (!canReturn) return { isEnabled: false, reason: NOTE_LOCKED_BY_STATE };
  if (!hasTimecode) return { isEnabled: false, reason: NOTE_LOCKED_BY_TIMECODE };

  return { isEnabled: true, reason: null };
}
