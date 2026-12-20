import { MAX_SEGMENT_SECONDS } from "./constants/storyboard.constant";
import { SegmentState } from "./enums/SegmentState.enum";
import type { StoryboardIndex, StoryboardSegment, TimelineCell } from "./storyboard.types";

/** Một cue phụ đề: khoảng thời gian (giây) và chữ. */
type Cue = {
  /** Giây bắt đầu cue. */
  start: number;
  /** Giây kết thúc cue. */
  end: number;
  /** Chữ của cue. */
  text: string;
};

/** Khoảng thời gian (giây) của một cảnh hoặc đoạn radio. */
type SegmentBound = {
  /** Giây bắt đầu. */
  start: number;
  /** Giây kết thúc. */
  end: number;
};

/** Đầu vào của `buildSegments`. */
type BuildSegmentsInput = {
  /** Phụ đề đã sắp theo thời gian. */
  cues: Cue[];
  /** Mốc cảnh/đoạn radio; có thì mỗi bound thành một đoạn. */
  bounds?: SegmentBound[];
};

/** Tiến độ đọc TTS theo phần. */
type TtsPart = {
  /** Số phần đã đọc xong. */
  done: number;
  /** Tổng số phần. */
  total: number;
};

/** Đầu vào của `timelineCells`. */
type TimelineCellsInput = {
  /** Chỉ mục storyboard đã lưu, nếu có. */
  index: StoryboardIndex | null;
  /** Asset video dài hiện tại. */
  longAssetId: number | null;
  /** Tiến độ đọc TTS theo phần, nếu có. */
  ttsPart: TtsPart | null;
  /** Các đoạn ước lượng khi chưa có chỉ mục dùng được. */
  fallback: StoryboardSegment[];
};

/**
 * Cho biết cue có giao khoảng mở với bound hay không.
 *
 * @param cue - Cue cần xét.
 * @param bound - Khoảng thời gian của đoạn.
 * @returns `false` khi cue chỉ chạm mép bound.
 */
function cueOverlapsBound(cue: Cue, bound: SegmentBound): boolean {
  return cue.start < bound.end && cue.end > bound.start;
}

/**
 * Nối chữ các cue bằng khoảng trắng.
 *
 * @param cues - Các cue theo thứ tự thời gian.
 * @returns Chuỗi rỗng khi không có cue.
 */
function joinCueTexts(cues: Cue[]): string {
  const texts = cues.map((cue) => cue.text);

  return texts.join(" ");
}

/**
 * Dựng một đoạn từ bound và các cue giao với nó.
 *
 * @param cues - Toàn bộ cue của video.
 * @param bound - Khoảng thời gian của đoạn.
 * @param i - Số thứ tự đoạn.
 * @returns Đoạn có chữ rỗng khi không cue nào giao với bound.
 */
function buildSegmentFromBound(cues: Cue[], bound: SegmentBound, i: number): StoryboardSegment {
  const overlappingCues = cues.filter((cue) => cueOverlapsBound(cue, bound));

  return { i, start: bound.start, end: bound.end, text: joinCueTexts(overlappingCues) };
}

/**
 * Gộp cue liên tiếp thành các nhóm không dài quá `MAX_SEGMENT_SECONDS`.
 *
 * @param cues - Các cue theo thứ tự thời gian.
 * @returns Các nhóm không rỗng; cue dài hơn mức tối đa đứng một mình.
 */
function groupCuesByMaxDuration(cues: Cue[]): Cue[][] {
  const groups: Cue[][] = [];
  for (const cue of cues) {
    const currentGroup = groups.at(-1);
    const exceedsMaxDuration = currentGroup !== undefined && cue.end - currentGroup[0].start > MAX_SEGMENT_SECONDS;
    if (currentGroup === undefined || exceedsMaxDuration) groups.push([cue]);
    else currentGroup.push(cue);
  }

  return groups;
}

/**
 * Dựng một đoạn từ nhóm cue liên tiếp.
 *
 * @param group - Nhóm cue không rỗng.
 * @param i - Số thứ tự đoạn.
 * @returns Đoạn kéo từ đầu cue đầu đến cuối cue cuối.
 */
function buildSegmentFromCueGroup(group: Cue[], i: number): StoryboardSegment {
  return { i, start: group[0].start, end: group[group.length - 1].end, text: joinCueTexts(group) };
}

/**
 * Dựng các đoạn storyboard từ phụ đề.
 *
 * @param input - `cues` là phụ đề đã sắp theo thời gian; `bounds` (nếu có) là mốc cảnh/đoạn radio.
 * @returns Có `bounds`: đúng một đoạn cho mỗi bound, kể cả bound không có cue (chữ rỗng). Không có: các cue gộp thành đoạn dài tối đa `MAX_SEGMENT_SECONDS`.
 */
export function buildSegments(input: BuildSegmentsInput): StoryboardSegment[] {
  const { cues, bounds } = input;
  if (bounds !== undefined) return bounds.map((bound, i) => buildSegmentFromBound(cues, bound, i));

  return groupCuesByMaxDuration(cues).map(buildSegmentFromCueGroup);
}

/**
 * Suy trạng thái ô ước lượng từ tiến độ đọc TTS.
 *
 * @param i - Số thứ tự ô.
 * @param ttsPart - Tiến độ TTS; `null` nghĩa là chưa có tiến độ.
 * @returns `Wait` khi không có tiến độ; ngược lại `Done` trước `done`, `Run` tại `done`, `Wait` sau đó.
 */
function resolveEstimatedState(i: number, ttsPart: TtsPart | null): SegmentState {
  if (ttsPart === null) return SegmentState.Wait;
  if (i < ttsPart.done) return SegmentState.Done;

  return i === ttsPart.done ? SegmentState.Run : SegmentState.Wait;
}

/**
 * Dựng ô timeline đã xong từ đoạn trong chỉ mục.
 *
 * @param segment - Đoạn của chỉ mục.
 * @param index - Chỉ mục chứa số cột của lưới.
 * @returns Ô `Done` có `frame` theo lưới.
 */
function buildIndexedCell(segment: StoryboardSegment, index: StoryboardIndex): TimelineCell {
  const frame = { col: segment.i % index.cols, row: Math.floor(segment.i / index.cols) };

  return { ...segment, state: SegmentState.Done, frame };
}

/**
 * Chọn các ô timeline để hiển thị.
 *
 * @param input - `index` là chỉ mục đã lưu; `longAssetId` là asset video dài hiện tại; `ttsPart` là tiến độ TTS; `fallback` là các đoạn ước lượng khi chưa có chỉ mục dùng được.
 * @returns Chỉ mục có `sourceAssetId` khớp `longAssetId`: mọi ô `Done` kèm `frame` theo lưới. Ngược lại: các ô `fallback` với `frame: null`, trạng thái theo `ttsPart`.
 */
export function timelineCells(input: TimelineCellsInput): TimelineCell[] {
  const { index, longAssetId, ttsPart, fallback } = input;
  if (index !== null && index.sourceAssetId === longAssetId) {
    return index.segments.map((segment) => buildIndexedCell(segment, index));
  }

  return fallback.map((segment) => ({ ...segment, state: resolveEstimatedState(segment.i, ttsPart), frame: null }));
}
