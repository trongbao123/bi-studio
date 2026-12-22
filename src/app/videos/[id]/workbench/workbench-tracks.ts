import type { CSSProperties } from "react";
import { SCENE_LABELS } from "@/app/studio/assets/radio-scenes";
import type { RadioEditorCue, RadioEditorModel, RadioEditorSegment } from "@/lib/radio-editor/types";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import type { TimelineCell } from "@/lib/storyboard/storyboard.types";
import { buildFrameStyle, hasTimecode, type TimelineModel } from "../timeline/timeline-data";

/** Một đoạn trên làn Cảnh và Kịch bản, chung cho hai nguồn dữ liệu. */
export interface WorkbenchSegment {
  /** Số thứ tự đoạn, đếm từ 0; trùng `seg` trên URL. */
  index: number;
  /** Giây bắt đầu. */
  start: number;
  /** Giây kết thúc. */
  end: number;
  /** Nhãn ngắn của đoạn: câu đầu (Chuyện đời có cảnh), tên bối cảnh (radio) hoặc lời đoạn (kênh khác). */
  label: string;
  /** Ảnh tĩnh của đoạn, null khi chưa có. */
  posterUrl: string | null;
  /** Kiểu nền cắt khung hình từ ảnh lưới, undefined khi chưa có khung hình thật. */
  frame: CSSProperties | undefined;
  /** Trạng thái dựng của đoạn. */
  state: SegmentState;
  /** Lời của đoạn khác bản thu gần nhất, cần đọc lại. */
  needsTts: boolean;
  /** Đoạn có mốc giờ thật để phát hoặc ghi chú theo giờ. */
  hasTimecode: boolean;
  /** Sắc thái cảnh ghi trong EDL, chỉ có ở Chuyện đời. */
  sceneLabel?: string;
}

/** Một câu phụ đề trên làn Giọng và Kịch bản. */
export interface WorkbenchCue {
  /** Vị trí gốc trong toàn video. */
  index: number;
  /** Đoạn chứa câu. */
  segmentIndex: number;
  /** Giây bắt đầu. */
  start: number;
  /** Giây kết thúc. */
  end: number;
  /** Chữ phụ đề. */
  text: string;
  /** Câu thuộc đoạn cần đọc lại. */
  needsTts: boolean;
}

/** Tiếng động ghi trong EDL. */
export interface WorkbenchEffect {
  /** Giây bắt đầu. */
  at: number;
  /** Thời lượng, giây. */
  duration: number;
  /** Loại tiếng động. */
  type: string;
}

/** Mô hình bốn làn chung cho mọi video, chuẩn hoá từ hai nguồn dữ liệu. */
export interface WorkbenchTracks {
  /** Tổng thời lượng, giây; không âm và hữu hạn. */
  duration: number;
  /** Đoạn theo thứ tự thời gian. */
  segments: WorkbenchSegment[];
  /** Câu phụ đề theo thứ tự thời gian; rỗng với kênh khác. */
  cues: WorkbenchCue[];
  /** Tên các bản nhạc được ghi công. */
  music: string[];
  /** Tiếng động theo thời gian. */
  effects: WorkbenchEffect[];
  /** Video đã có bản dài nhưng chưa có chỉ mục khung hình khớp. */
  isFramesMissing: boolean;
  /** Địa chỉ ảnh lưới khung hình, null khi chưa có. */
  spriteUrl: string | null;
}

/** Nguồn dữ liệu của xưởng cho một video. */
export interface WorkbenchTracksInput {
  /** Mô hình biên tập Chuyện đời, null với kênh khác. */
  editor: RadioEditorModel | null;
  /** Dải đoạn của storyboard, dùng khi không có mô hình biên tập. */
  timeline: TimelineModel;
  /** Thời lượng bản dài đã biết, null khi chưa biết. */
  durationSec: number | null;
  /** Tên bản nhạc của kênh khác; Chuyện đời lấy từ mô hình biên tập. */
  music?: readonly string[];
}

/**
 * Lọc thời lượng hợp lệ.
 *
 * @param value - Thời lượng đã biết, giây.
 * @returns `value` khi là số hữu hạn dương, không thì null.
 */
function validDuration(value: number | null): number | null {
  if (value === null) return null;

  const isUsable = Number.isFinite(value) && value > 0;

  return isUsable ? value : null;
}

/**
 * Nhãn của đoạn biên tập.
 *
 * @param segment - Đoạn biên tập.
 * @param lifeScenes - Video dựng bằng ảnh cảnh của Chuyện đời.
 * @returns Câu đầu khi dựng bằng ảnh cảnh, tên bối cảnh khi là radio.
 */
function editorSegmentLabel(segment: RadioEditorSegment, lifeScenes: boolean): string {
  if (lifeScenes) return segment.firstLine;

  return SCENE_LABELS[segment.scene];
}

/**
 * Chuyển mô hình biên tập Chuyện đời thành bốn làn.
 *
 * @param editor - Mô hình biên tập.
 * @returns Mô hình làn với đoạn, câu, nhạc và tiếng động của editor.
 */
function tracksFromEditor(editor: RadioEditorModel): WorkbenchTracks {
  const lifeScenes = Boolean(editor.lifeScenes);
  const retellSegments = editor.segments.filter((segment) => segment.needsTts);
  const retellIndexList = retellSegments.map((segment) => segment.index);
  const retellIndexes = new Set(retellIndexList);
  const segments = editor.segments.map((segment) => toEditorSegment(segment, lifeScenes));
  const cues = editor.cues.map((cue) => toEditorCue(cue, retellIndexes));
  const duration = validDuration(editor.duration) ?? 0;

  return { duration, segments, cues, music: editor.music, effects: editor.effects ?? [], isFramesMissing: false, spriteUrl: null };
}

/**
 * Đoạn biên tập thành đoạn của xưởng.
 *
 * @param segment - Đoạn biên tập.
 * @param lifeScenes - Video dựng bằng ảnh cảnh của Chuyện đời.
 * @returns Đoạn của xưởng, trạng thái Done vì mô hình biên tập chỉ có bản đã dựng.
 */
function toEditorSegment(segment: RadioEditorSegment, lifeScenes: boolean): WorkbenchSegment {
  const { index, start, end, posterUrl, needsTts, sceneLabel } = segment;
  const label = editorSegmentLabel(segment, lifeScenes);

  return { index, start, end, label, posterUrl, frame: undefined, state: SegmentState.Done, needsTts, hasTimecode: end > start, sceneLabel };
}

/**
 * Câu biên tập thành câu của xưởng.
 *
 * @param cue - Câu biên tập.
 * @param retellIndexes - Chỉ số các đoạn cần đọc lại.
 * @returns Câu của xưởng, `needsTts` khi đoạn chứa câu cần đọc lại.
 */
function toEditorCue(cue: RadioEditorCue, retellIndexes: ReadonlySet<number>): WorkbenchCue {
  const { index, segmentIndex, start, end, text } = cue;
  const needsTts = retellIndexes.has(segmentIndex);

  return { index, segmentIndex, start, end, text, needsTts };
}

/**
 * Ô storyboard thành đoạn của xưởng.
 *
 * @param cell - Ô của dải storyboard.
 * @param timeline - Dải storyboard chứa ảnh lưới.
 * @returns Đoạn của xưởng, lời đoạn làm nhãn, khung hình cắt từ ảnh lưới khi có.
 */
function toCellSegment(cell: TimelineCell, timeline: TimelineModel): WorkbenchSegment {
  const { i, start, end, text, state } = cell;
  const frame = buildFrameStyle(cell, timeline.sprite);

  return { index: i, start, end, label: text, posterUrl: null, frame, state, needsTts: false, hasTimecode: hasTimecode(cell) };
}

/**
 * Chuyển dải storyboard của kênh khác thành bốn làn.
 *
 * @param input - Nguồn dữ liệu của xưởng, dùng phần storyboard.
 * @returns Mô hình làn không có câu theo thời gian; thời lượng lấy mốc cuối khi chưa biết.
 */
function tracksFromTimeline({ timeline, durationSec, music }: WorkbenchTracksInput): WorkbenchTracks {
  const segments = timeline.cells.map((cell) => toCellSegment(cell, timeline));
  const lastEnd = segments.length > 0 ? segments[segments.length - 1].end : 0;
  const duration = validDuration(durationSec) ?? lastEnd;
  const spriteUrl = timeline.sprite?.url ?? null;

  const musicNames = [...(music ?? [])];
  const { isFramesMissing } = timeline;

  return { duration, segments, cues: [], music: musicNames, effects: [], isFramesMissing, spriteUrl };
}

/** Các câu và đoạn cần đọc lại của bản dựng. */
export interface RetellSummary {
  /** Số câu thuộc đoạn cần đọc lại. */
  cueCount: number;
  /** Chỉ số (đếm từ 0) các đoạn cần đọc lại. */
  segmentIndexes: number[];
}

/**
 * Đếm phần cần đọc lại để dải trạng thái báo.
 *
 * @param tracks - Mô hình bốn làn.
 * @returns Số câu và các đoạn có lời khác bản thu gần nhất.
 */
export function summarizeRetell({ segments, cues }: WorkbenchTracks): RetellSummary {
  const retellSegments = segments.filter((segment) => segment.needsTts);
  const retellCues = cues.filter((cue) => cue.needsTts);
  const segmentIndexes = retellSegments.map((segment) => segment.index);

  return { cueCount: retellCues.length, segmentIndexes };
}

/**
 * Chuẩn hoá hai nguồn dữ liệu thành một mô hình bốn làn cho xưởng.
 *
 * @remarks
 * Có `editor` (Chuyện đời): đoạn, câu, nhạc và tiếng động lấy từ mô hình biên tập; câu thuộc đoạn `needsTts` được đánh dấu cần đọc lại.
 * Không có `editor` (kênh khác): mỗi ô storyboard là một đoạn, không có câu theo thời gian, khung hình cắt từ ảnh lưới.
 *
 * @param input - Mô hình biên tập, dải storyboard, thời lượng đã biết và nhạc.
 * @returns Mô hình làn; không đoạn nào thì mảng rỗng và thời lượng 0, không bao giờ NaN.
 */
export function toWorkbenchTracks(input: WorkbenchTracksInput): WorkbenchTracks {
  if (input.editor) return tracksFromEditor(input.editor);

  return tracksFromTimeline(input);
}
