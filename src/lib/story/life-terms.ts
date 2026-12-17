import { LIFE_EMOTION_WORD_CHAR } from "./constants/life-emotion.constant";

/** Biểu thức khớp nguyên cụm (dài trước), ranh giới là chữ/số Unicode nên đúng với tiếng Việt có dấu. */
export function termsPattern(terms: readonly string[]): RegExp {
  const normalized = terms.map(term => term.normalize("NFC"));
  const longestFirst = normalized.sort((left, right) => right.length - left.length);
  const alternatives = longestFirst.join("|");

  return new RegExp(`(?<!${LIFE_EMOTION_WORD_CHAR})(?:${alternatives})(?!${LIFE_EMOTION_WORD_CHAR})`, "giu");
}

/** Số lần biểu thức (cờ g) khớp trong văn bản. */
export function countMatches(text: string, pattern: RegExp): number {
  const matches = text.match(pattern);

  return matches?.length ?? 0;
}

/** Văn bản có khớp biểu thức không, không phụ thuộc trạng thái `lastIndex` của cờ g. */
export function hasMatch(text: string, pattern: RegExp): boolean {
  return countMatches(text, pattern) > 0;
}
