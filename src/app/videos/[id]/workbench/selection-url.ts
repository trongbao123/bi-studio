import { CUE_PARAM, HREF_PARSE_ORIGIN, NON_NEGATIVE_INTEGER, SCENE_PARAM, SEGMENT_PARAM } from "./constants/workbench.constant";

/** Đoạn có thể được chọn. */
export interface SelectableSegment {
  /** Số thứ tự đoạn, trùng `seg` trên URL. */
  index: number;
}

/** Câu có thể được chọn. */
export interface SelectableCue {
  /** Vị trí gốc, trùng `cue` trên URL. */
  index: number;
  /** Đoạn chứa câu. */
  segmentIndex: number;
}

/** Nguồn đọc tham số, khớp `URLSearchParams` và `ReadonlyURLSearchParams`. */
export interface SearchParamSource {
  /** Giá trị đầu tiên của tham số, null khi không có. */
  get: (name: string) => string | null;
}

/** Đầu vào đọc lựa chọn từ URL. */
export interface ParseSelectionInput {
  /** Tham số của URL hiện tại. */
  params: SearchParamSource;
  /** Đoạn theo thứ tự thời gian. */
  segments: readonly SelectableSegment[];
  /** Câu theo thứ tự thời gian. */
  cues: readonly SelectableCue[];
  /** Đoạn mở sẵn khi URL không có `seg` (đoạn đang dựng), undefined thì mở đoạn đầu. */
  defaultSegment?: number;
}

/** Đoạn và câu đang chọn. */
export interface WorkbenchSelection {
  /** Đoạn đang chọn; undefined khi video không có đoạn nào. */
  segmentIndex: number | undefined;
  /** Câu đang chọn; câu đầu của đoạn khi URL không chỉ rõ, undefined khi đoạn không có câu. */
  cueIndex: number | undefined;
  /** URL chỉ rõ một câu thuộc đoạn đang chọn. */
  isCueExplicit: boolean;
}

/** Lựa chọn muốn ghi lên URL. */
export interface SelectionTarget {
  /** Đoạn cần chọn. */
  segmentIndex: number;
  /** Câu cần chọn; bỏ trống thì xoá `cue` khỏi URL. */
  cueIndex?: number;
}

/** Không có đoạn nào để chọn. */
const NO_SELECTION: WorkbenchSelection = { segmentIndex: undefined, cueIndex: undefined, isCueExplicit: false };

/**
 * Đọc số nguyên không âm từ một tham số.
 *
 * @param text - Giá trị tham số, null khi không có.
 * @returns Số nguyên, hoặc undefined khi không phải chuỗi chữ số.
 */
function parseIndex(text: string | null): number | undefined {
  if (text === null || !NON_NEGATIVE_INTEGER.test(text)) return undefined;

  return Number(text);
}

/**
 * Đọc đoạn và câu đang chọn từ URL; URL là input không tin cậy.
 *
 * @remarks
 * `seg` không phải số hoặc không có trong video thì rơi về đoạn đầu. `cue` chỉ được nhận khi thuộc đúng đoạn đang chọn;
 * không thì câu đầu của đoạn nhưng không tính là chọn rõ.
 *
 * @param input - Tham số URL, đoạn và câu của video.
 * @returns Lựa chọn hợp lệ; không có đoạn thì mọi trường undefined.
 */
export function parseSelection({ params, segments, cues, defaultSegment }: ParseSelectionInput): WorkbenchSelection {
  if (segments.length === 0) return NO_SELECTION;

  const firstSegment = segments[0];
  const rawSegment = params.get(SEGMENT_PARAM);
  const requestedSegment = rawSegment === null ? defaultSegment : parseIndex(rawSegment);
  const segment = segments.find((item) => item.index === requestedSegment) ?? firstSegment;
  const requestedCue = parseIndex(params.get(CUE_PARAM));
  const explicitCue = cues.find((cue) => cue.index === requestedCue && cue.segmentIndex === segment.index);
  const firstCue = cues.find((cue) => cue.segmentIndex === segment.index);
  const cueIndex = (explicitCue ?? firstCue)?.index;

  return { segmentIndex: segment.index, cueIndex, isCueExplicit: explicitCue !== undefined };
}

/** Đoạn và câu đang chọn cùng mốc giờ của chúng. */
export interface SelectionStartInput {
  /** Lựa chọn đã đọc từ URL. */
  selection: WorkbenchSelection;
  /** Các đoạn kèm giây bắt đầu. */
  segments: readonly (SelectableSegment & { start: number })[];
  /** Các câu kèm giây bắt đầu. */
  cues: readonly { index: number; start: number }[];
}

/**
 * Giây mà kim phải đứng khi mở hoặc đổi lựa chọn.
 *
 * @param input - Lựa chọn, đoạn và câu.
 * @returns Đầu câu khi URL chỉ rõ câu; không thì đầu đoạn; 0 khi không có đoạn.
 */
export function selectionStartTime({ selection, segments, cues }: SelectionStartInput): number {
  const cue = selection.isCueExplicit ? cues.find((item) => item.index === selection.cueIndex) : undefined;
  if (cue) return cue.start;

  const segment = segments.find((item) => item.index === selection.segmentIndex);

  return segment?.start ?? 0;
}

/**
 * Tách URL thành phần đường dẫn tương đối để ghi vào lịch sử trình duyệt.
 *
 * @param url - URL đã phân tích.
 * @returns Đường dẫn, query và hash.
 */
function relativeHref(url: URL): string {
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Ghép URL sau khi người dùng chọn đoạn hoặc câu.
 *
 * @param href - URL hiện tại, tuyệt đối hoặc tương đối.
 * @param target - Đoạn và câu cần chọn.
 * @returns Đường dẫn tương đối giữ mọi tham số khác và hash, xoá `scene`, ghi `seg`, và `cue` khi có.
 */
export function selectionHref(href: string, { segmentIndex, cueIndex }: SelectionTarget): string {
  const url = new URL(href, HREF_PARSE_ORIGIN);
  url.searchParams.set(SEGMENT_PARAM, String(segmentIndex));
  url.searchParams.delete(SCENE_PARAM);
  if (cueIndex === undefined) url.searchParams.delete(CUE_PARAM);
  else url.searchParams.set(CUE_PARAM, String(cueIndex));

  return relativeHref(url);
}

/**
 * Ghép URL sau khi đổi bộ lọc bối cảnh ở cùng đoạn.
 *
 * @param href - URL hiện tại, tuyệt đối hoặc tương đối.
 * @param scene - Bối cảnh cần lọc.
 * @returns Đường dẫn tương đối giữ mọi tham số khác.
 */
export function sceneHref(href: string, scene: string): string {
  const url = new URL(href, HREF_PARSE_ORIGIN);
  url.searchParams.set(SCENE_PARAM, scene);

  return relativeHref(url);
}
