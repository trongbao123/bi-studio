/** Các vai của đoàn phim tham gia viết/chấm/sửa kịch bản; có lượt đang chạy thì truyện chưa viết lại xong. */
export const REWRITING_ROLES = ["writer", "critic", "script-editor", "story-architect"] as const;

/** `finished` = viết xong; `running` = còn lượt viết/chấm đang chạy; `stalled` = chưa xong mà không lượt nào chạy (job bị huỷ/hết giờ). */
export type RewriteProgress = "finished" | "running" | "stalled";

/** Đầu vào `rewriteProgressOf`: tín hiệu của chương đang được viết lại. */
export type RewriteProgressInput = {
  content: string;
  /** Chỉ lượt "finish" ghi `draft`; lượt start/continue ghi `outline`. */
  chapterStatus: string;
  /** Có lượt của `REWRITING_ROLES` đang chạy cho chương. */
  writerBusy: boolean;
};

/** Một nơi duy nhất quyết định truyện viết lại đã xong chưa — nút Dọn ảnh cũ, server action, pipeline và bỏ khoá cùng dùng. */
export function rewriteProgressOf({ content, chapterStatus, writerBusy }: RewriteProgressInput): RewriteProgress {
  if (writerBusy) return "running";
  return content.trim() && chapterStatus === "draft" ? "finished" : "stalled";
}
