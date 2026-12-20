import type { SegmentState } from "./enums/SegmentState.enum";

/** Một đoạn của video dài: khoảng thời gian (giây) và lời đọc tương ứng. */
export type StoryboardSegment = {
  /** Số thứ tự đoạn, bắt đầu từ 0. */
  i: number;
  /** Giây bắt đầu đoạn. */
  start: number;
  /** Giây kết thúc đoạn. */
  end: number;
  /** Lời đọc rơi vào đoạn. */
  text: string;
};

/** Chỉ mục storyboard lưu trong meta video: ảnh lưới + các đoạn, gắn với đúng một bản video dài. */
export type StoryboardIndex = {
  /** Phiên bản định dạng chỉ mục. */
  v: 1;
  /** Asset video dài mà ảnh lưới được cắt ra; lệch với asset hiện tại thì chỉ mục hết hiệu lực. */
  sourceAssetId: number;
  /** Asset ảnh lưới. */
  spriteAssetId: number;
  /** Số cột của ảnh lưới. */
  cols: number;
  /** Chiều rộng một ô, pixel. */
  cellW: number;
  /** Chiều cao một ô, pixel. */
  cellH: number;
  /** Các đoạn theo thứ tự thời gian; đoạn i nằm ở ô i của lưới. */
  segments: StoryboardSegment[];
};

/** Ô timeline hiển thị: đoạn kèm trạng thái và vị trí khung hình trong ảnh lưới (null khi chưa có ảnh). */
export type TimelineCell = StoryboardSegment & {
  /** Trạng thái dựng của ô. */
  state: SegmentState;
  /** Vị trí ô trong ảnh lưới; null với ô ước lượng. */
  frame: { col: number; row: number } | null;
};
