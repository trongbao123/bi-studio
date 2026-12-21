import { ChapterPageState } from "../enums/ChapterPageState.enum";
import { ChapterCastTrait } from "../enums/ChapterCastTrait.enum";

/** Trạng thái mà form sửa chữ bị tắt. */
export const CHAPTER_TEXT_LOCKED_STATES: readonly ChapterPageState[] = [ChapterPageState.Writing, ChapterPageState.Held, ChapterPageState.Approved];

/** Nhãn nút chính khi AI đang viết nhưng chưa biết phần nào. */
export const CHAPTER_WRITING_LABEL = "Đang viết…";

/** Nhãn nút chính theo từng việc. */
export const CHAPTER_PRIMARY_LABELS = {
  rewrite: "Viết lại",
  write: "Viết chương",
  saveHeld: "Lưu và dựng lại",
  approve: "Duyệt chương",
  viewVideo: "Xem video",
} as const;

/** Lý do nút duyệt bị tắt khi chương chưa có chữ. */
export const CHAPTER_NO_CONTENT_REASON = "Chương chưa có chữ để duyệt.";

/** Nhãn tiếng Việt của từng đặc điểm nhân vật. */
export const CHAPTER_CAST_TRAIT_LABELS: Record<ChapterCastTrait, string> = {
  [ChapterCastTrait.Want]: "Muốn",
  [ChapterCastTrait.Need]: "Cần",
  [ChapterCastTrait.Fear]: "Sợ",
  [ChapterCastTrait.Flaw]: "Điểm yếu",
};

/** Số dòng tối đa của danh sách chương trước khi chuyển sang cửa sổ quanh chương hiện tại. */
export const CHAPTER_LIST_MAX_ROWS = 300;

/** Số chương mỗi bên của cửa sổ quanh chương hiện tại. */
export const CHAPTER_LIST_WINDOW_RADIUS = 30;
