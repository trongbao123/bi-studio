import type { CSSProperties } from "react";
import type { VideoProgress } from "@/lib/flow/progress";
import { STORYBOARD_FILE } from "@/lib/storyboard/constants/storyboard.constant";
import { timelineCells } from "@/lib/storyboard/segments";
import type { StoryboardIndex, StoryboardSegment, TimelineCell } from "@/lib/storyboard/storyboard.types";
import { SECONDS_PER_MINUTE } from "@/lib/storyboard/constants/storyboard.constant";
import { CLOCK_DIGITS, PERCENT } from "./constants/timeline.constant";
import { StripState } from "./enums/StripState.enum";
import { STRIP_STATE_BY_STEP_STATE } from "./step-strip";

/** Ảnh lưới khung hình dùng chung cho mọi ô của dải. */
export type TimelineSprite = {
  /** Địa chỉ ảnh lưới, kèm `?v=` để trình duyệt giữ cache theo bản dựng. */
  url: string;
  /** Số cột của lưới. */
  cols: number;
  /** Số hàng của lưới. */
  rows: number;
};

/** Dữ liệu dải đoạn đã tính ở server, truyền được sang client. */
export type TimelineModel = {
  /** Các ô theo thứ tự thời gian. */
  cells: TimelineCell[];
  /** Ảnh lưới khi chỉ mục khớp bản dựng hiện tại, null khi chưa có. */
  sprite: TimelineSprite | null;
  /** Video đã có `long.mp4` nhưng chưa có chỉ mục khớp: ô sọc nghĩa là chưa có khung hình, không phải chưa tới lượt. */
  isFramesMissing: boolean;
};

/** Đầu vào của `buildTimelineModel`. */
type TimelineModelInput = {
  /** Video đang xem. */
  videoId: number;
  /** Chỉ mục storyboard đã lưu, null khi chưa có. */
  index: StoryboardIndex | null;
  /** Asset `long.mp4` hiện tại, null khi chưa dựng xong. */
  longAssetId: number | null;
  /** Tiến độ pipeline của video. */
  progress: VideoProgress;
};

/** Một ghi chú của chủ kênh gắn với khoảng thời gian của đoạn. */
export type SegmentNote = {
  /** Giây bắt đầu đoạn. */
  at: number;
  /** Giây kết thúc đoạn. */
  until: number;
  /** Nội dung ghi chú đã cắt khoảng trắng hai đầu. */
  note: string;
};

/**
 * Dựng các đoạn trống khi mới biết số phần đọc giọng mà chưa biết mốc giờ hay chữ.
 *
 * @param total - Tổng số phần đọc giọng.
 * @returns Đoạn có mốc 0–0 và chữ rỗng.
 */
function buildPlaceholderSegments(total: number): StoryboardSegment[] {
  return Array.from({ length: total }, (_, i) => ({ i, start: 0, end: 0, text: "" }));
}

/**
 * Chọn các đoạn ước lượng khi chưa có chỉ mục dùng được.
 *
 * @param progress - Tiến độ pipeline.
 * @returns Cảnh dài của video không radio nếu có; không thì các phần đọc giọng; không có gì thì rỗng.
 */
function pickFallbackSegments(progress: VideoProgress): StoryboardSegment[] {
  const scenes = progress.scenes?.long ?? [];
  if (scenes.length > 0) return scenes.map(({ i, start, end, text }) => ({ i, start, end, text }));

  return buildPlaceholderSegments(progress.steps.tts?.long?.total ?? 0);
}

/**
 * Suy tiến độ đọc giọng để tô trạng thái các ô ước lượng.
 *
 * @param progress - Tiến độ pipeline.
 * @returns Tiến độ khi bước đọc giọng đang chạy; `null` khi chưa chạy hoặc đã xong (ô ước lượng không còn đại diện cho đoạn đã có khung hình, nên hiện sọc).
 */
function resolveTtsPart(progress: VideoProgress): { done: number; total: number } | null {
  const step = progress.steps.tts;
  const ttsState = step ? STRIP_STATE_BY_STEP_STATE[step.state] : null;

  return ttsState === StripState.Run && step?.long ? step.long : null;
}

/**
 * Dựng dữ liệu dải đoạn của trang video.
 *
 * @param input - Video, chỉ mục storyboard, bản dựng hiện tại và tiến độ.
 * @returns Chỉ mục khớp `longAssetId` thì ô có khung hình và `sprite`; lệch hoặc chưa có thì ô ước lượng và `sprite: null`; đọc giọng đã xong mà thiếu chỉ mục thì mọi ô sọc (`Wait`).
 */
export function buildTimelineModel({ videoId, index, longAssetId, progress }: TimelineModelInput): TimelineModel {
  const fallback = pickFallbackSegments(progress);
  const ttsPart = resolveTtsPart(progress);
  const cells = timelineCells({ index, longAssetId, ttsPart, fallback });
  const isIndexCurrent = index !== null && index.sourceAssetId === longAssetId;
  if (!isIndexCurrent) return { cells, sprite: null, isFramesMissing: longAssetId !== null };

  const url = `/api/videos/${videoId}/${STORYBOARD_FILE}?v=${index.spriteAssetId}`;

  return { cells, isFramesMissing: false, sprite: { url, cols: index.cols, rows: Math.ceil(index.segments.length / index.cols) } };
}

/**
 * Định dạng số giây thành mm:ss; phút tính tổng, không tách giờ.
 *
 * @param totalSeconds - Giây từ đầu video, phần lẻ bị bỏ.
 * @returns Ví dụ `41:10`.
 */
export function formatClock(totalSeconds: number): string {
  const wholeSeconds = Math.floor(totalSeconds);
  const minutes = String(Math.floor(wholeSeconds / SECONDS_PER_MINUTE)).padStart(CLOCK_DIGITS, "0");
  const seconds = String(wholeSeconds % SECONDS_PER_MINUTE).padStart(CLOCK_DIGITS, "0");

  return `${minutes}:${seconds}`;
}

/**
 * Cho biết đoạn có mốc giờ thật để phát hoặc ghi chú theo giờ.
 *
 * @param cell - Ô của dải.
 * @returns `false` với ô ước lượng chưa biết mốc (kết thúc không sau bắt đầu).
 */
export function hasTimecode(cell: TimelineCell): boolean {
  return cell.end > cell.start;
}

/**
 * Gom ghi chú các đoạn thành danh sách gửi cho `returnVideoWithNotes`.
 *
 * @param cells - Các ô của dải, theo thứ tự thời gian.
 * @param noteBySegment - Ghi chú gõ ở từng đoạn, tra theo số thứ tự đoạn `i`.
 * @returns Ghi chú không trắng, theo thứ tự đoạn, kèm mốc giờ của đoạn.
 */
export function collectSegmentNotes(cells: TimelineCell[], noteBySegment: Record<number, string>): SegmentNote[] {
  const notes: SegmentNote[] = [];
  for (const cell of cells) {
    const note = (noteBySegment[cell.i] ?? "").trim();
    if (note) notes.push({ at: cell.start, until: cell.end, note });
  }

  return notes;
}

/**
 * Kiểu nền cắt đúng khung hình của ô từ ảnh lưới, co theo kích thước ô hiển thị.
 *
 * @param cell - Ô của dải.
 * @param sprite - Ảnh lưới, null khi chưa có.
 * @returns Kiểu nền dùng biến `--storyboard` đặt ở khối ngoài; undefined khi ô chưa có khung hình thật.
 */
export function buildFrameStyle(cell: TimelineCell, sprite: TimelineSprite | null): CSSProperties | undefined {
  if (!cell.frame || !sprite) return undefined;

  const columnShare = sprite.cols > 1 ? cell.frame.col / (sprite.cols - 1) : 0;
  const rowShare = sprite.rows > 1 ? cell.frame.row / (sprite.rows - 1) : 0;

  const backgroundSize = `${sprite.cols * PERCENT}% ${sprite.rows * PERCENT}%`;
  const backgroundPosition = `${columnShare * PERCENT}% ${rowShare * PERCENT}%`;

  return { backgroundImage: "var(--storyboard)", backgroundSize, backgroundPosition };
}
