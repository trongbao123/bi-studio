import type { Chapter } from "@/db/schema";
import type { OpeningStyle } from "./enums/OpeningStyle.enum";
import { storedOpeningStyle } from "./life-rival-opening";

/** Ngữ cảnh lint mở đầu chuyện đời: tiêu đề video (không được đọc lại trong thân) và kiểu mở đã giao cho chương. */
export type LifeOpeningLintContext = {
  /** Tiêu đề video của chương. */
  title?: string;
  /** Kiểu mở đã giao hoặc đã lưu. */
  style?: OpeningStyle | null;
};

/** Ngữ cảnh lint của một chương chuyện đời. */
export function lifeLintContext(chapter: Chapter): LifeOpeningLintContext {
  const style = storedOpeningStyle(null, chapter);

  return { title: chapter.title, style };
}

/** Đầu vào `finishedOpeningStyle`. */
type FinishedOpeningStyleInput = {
  /** Kiểu cổng teaser trả về (vắng khi cổng trước chặn nên teaser không chạy). */
  gated: OpeningStyle | null | undefined;
  /** Chương đang chốt. */
  chapter: Chapter;
  /** Chuyện đời mới có kiểu mở của đối thủ. */
  isLife: boolean;
};

/** Kiểu mở lưu lúc chốt chương: chuyện đời luôn lưu kiểu đã giao cho Writer, kể cả khi cổng chặn; thể loại khác giữ nguyên kết quả cổng. */
export function finishedOpeningStyle({ gated, chapter, isLife }: FinishedOpeningStyleInput): OpeningStyle | null | undefined {
  return isLife ? storedOpeningStyle(gated, chapter) : gated;
}
