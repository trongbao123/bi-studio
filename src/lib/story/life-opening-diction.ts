import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { containsTerm, normalizeText } from "./life-teaser-text";

/** Những cụm dẫn tin đã xuất hiện trong các bản nghe hoặc được chủ kênh chỉ ra. */
export const LIFE_OPENING_NEWS_PHRASES = [
  "chưa dừng ở đó", "bất ngờ", "đột ngột", "lặng lẽ xuất hiện", "không ai ngờ", "biến cố ập đến", "rộ tin",
] as const;

/** Mỗi cụm chỉ phát sinh một phản hồi, dù xuất hiện nhiều lần. */
export function openingDictionIssues(opening: string): string[] {
  const normalized = normalizeText(opening);
  const phrases = LIFE_OPENING_NEWS_PHRASES.filter(phrase => containsTerm(normalized, phrase));
  const issues = phrases.map(phrase => promptText(LifePromptKey.IssueBannedPhrase, { phrase }));

  return issues;
}

