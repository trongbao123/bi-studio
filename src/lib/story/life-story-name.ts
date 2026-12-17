import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { LIFE_STORY_NAME_FALLBACK, LIFE_STORY_NAME_MAX_WORDS, LIFE_STORY_NAME_MIN_WORDS, LIFE_TITLE_MAX_SHARED_WORDS } from "./constants/life-rival.constant";
import type { LifeStoryBible } from "./life-bible";
import { normalizedWords, wordNgrams } from "./life-teaser-text";

/** Nguồn để chọn tên truyện: tiêu đề video và hồ sơ đã lưu của chương. */
type StoryNameSource = {
  /** Tiêu đề YouTube của chương. */
  title: string;
  /** Hồ sơ truyện do Architect dựng (có thể chưa có). */
  storyBible?: Pick<LifeStoryBible, "storyName"> | null;
};

/** Hai văn bản có chung một cụm dài hơn `LIFE_TITLE_MAX_SHARED_WORDS` chữ liên tiếp (chuẩn hoá NFC, không phân biệt hoa thường). */
function sharesLongRun(text: string, title: string): boolean {
  const gramSize = LIFE_TITLE_MAX_SHARED_WORDS + 1;
  const titleGrams = wordNgrams(title, gramSize);
  const textGrams = wordNgrams(text, gramSize);

  return [...titleGrams].some((gram) => textGrams.has(gram));
}

/** Tên truyện hợp lệ: 3–9 chữ và không chép dài từ tiêu đề video. */
function isUsableStoryName(name: string | undefined, title: string): name is string {
  if (!name) {
    return false;
  }

  const wordCount = normalizedWords(name).length;
  const isLengthOk = wordCount >= LIFE_STORY_NAME_MIN_WORDS && wordCount <= LIFE_STORY_NAME_MAX_WORDS;

  return isLengthOk && !sharesLongRun(name, title);
}

/** Tên truyện người dẫn đọc khi mời nghe: tên Architect sinh nếu hợp lệ, không thì tên tất định theo chủ đề kênh. */
export function lifeStoryNameOf(source: StoryNameSource): string {
  const name = source.storyBible?.storyName?.trim();
  if (isUsableStoryName(name, source.title)) {
    return name;
  }

  return LIFE_STORY_NAME_FALLBACK;
}

/** Lỗi gửi biên tập khi thân truyện đọc lại tiêu đề video (trùng hơn 4 chữ liên tiếp); rỗng = đạt. */
export function titleInBodyIssues(body: string, title: string): string[] {
  if (!title.trim() || !sharesLongRun(body, title)) {
    return [];
  }

  const issue = promptText(LifePromptKey.OpeningIssueTitleInBody, { title });

  return [issue];
}
