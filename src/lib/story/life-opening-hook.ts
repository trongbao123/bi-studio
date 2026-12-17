import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptList, promptText } from "@/lib/prompts/store";
import { LIFE_HOOK_SENTENCES } from "./constants/life-rival.constant";
import { isRivalLeadInSentence } from "./life-rival-opening";
import { titleInBodyIssues } from "./life-story-name";
import { sentencesOf } from "./life-teaser-text";

/** Cờ regex của các mẫu hook: không phân biệt hoa thường, hiểu Unicode. */
const HOOK_PATTERN_FLAGS = "iu";

/** Ghép các nhánh của một khoá mẫu thành một regex; khoá rỗng thì không khớp gì. */
function patternOf(key: LifePromptKey): RegExp | null {
  const branches = promptList(key).filter(Boolean);
  if (!branches.length) {
    return null;
  }

  const pattern = new RegExp(branches.join("|"), HOOK_PATTERN_FLAGS);

  return pattern;
}

/** Có mẫu của khoá `key` khớp văn bản không (khoá rỗng = không khớp). */
function matches(key: LifePromptKey, text: string): boolean {
  const pattern = patternOf(key);

  return pattern?.test(text) ?? false;
}

/** Các câu đầu mang nội dung truyện: bỏ câu chào kênh, câu mời nghe, lấy `LIFE_HOOK_SENTENCES` câu. */
function hookWindow(opening: string): string[] {
  const contentSentences = sentencesOf(opening).filter((sentence) => !isRivalLeadInSentence(sentence));

  return contentSentences.slice(0, LIFE_HOOK_SENTENCES);
}

/**
 * Hook mở đầu mọi kiểu: câu đầu không được là châm ngôn/ẩn dụ trừu tượng, và trong ba câu đầu (bỏ câu chào kênh, mời nghe)
 * phải có cả cách gọi nhân vật/quan hệ lẫn hành động ức hiếp hoặc thứ bị mất. Rỗng = đạt.
 */
export function openingHookIssues(opening: string): string[] {
  const window = hookWindow(opening);
  if (!window.length) {
    return [];
  }

  const text = window.join(" ");
  const isAbstract = matches(LifePromptKey.HookAbstractPattern, window[0]);
  const isConcrete = matches(LifePromptKey.HookRelationPattern, text) && matches(LifePromptKey.HookActionPattern, text);
  const issueKey = isAbstract ? LifePromptKey.OpeningIssueHookAbstract : LifePromptKey.OpeningIssueHookConcrete;
  const hasIssue = isAbstract || !isConcrete;

  return hasIssue ? [promptText(issueKey)] : [];
}

/** Lỗi cổng máy của lời mở kiểu đối thủ: hook cụ thể và không đọc lại tiêu đề video. */
export function rivalHookIssues(opening: string, title: string): string[] {
  const hook = openingHookIssues(opening);
  const titleRead = titleInBodyIssues(opening, title);

  return [...hook, ...titleRead];
}
