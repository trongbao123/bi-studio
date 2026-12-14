import { StoryPromptKey } from "../enums/StoryPromptKey.enum";
import { list, text, type PromptSpec } from "./spec";

/** Loại và biến của từng khoá truyện (tiên hiệp, lịch sử, meta-rules). */
export const STORY_PROMPT_SPECS: Record<StoryPromptKey, PromptSpec> = {
  [StoryPromptKey.MetaNoNameRule]: text(),
  [StoryPromptKey.MetaHookTitleRule]: text(),
  [StoryPromptKey.MetaColdOpenRule]: text(),
  [StoryPromptKey.MetaThumbTextRule]: text(),
};
