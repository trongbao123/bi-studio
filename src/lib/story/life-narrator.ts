import { UNICODE_FORM } from "./life-promise";

/** Từ khoá ngôi kể trong dòng "Người kể" của dàn ý. */
const NARRATOR_LINE = /^[\s\-•*]*người kể\s*:(.*)$/im;

/** Dấu hiệu ngôi thứ ba trong dòng "Người kể" (xét trước ngôi thứ nhất vì có thể ghi "không xưng tôi"). */
const THIRD_PERSON_HINT = /ngôi\s*(?:thứ\s*)?(?:ba|3)\b/u;

/** Dấu hiệu ngôi thứ nhất trong dòng "Người kể". */
const FIRST_PERSON_HINT = /xưng\s+tôi|ngôi\s*(?:thứ\s*)?(?:nhất|1|một)\b|\btôi\b/u;

/** Ngôi kể từ dòng "Người kể" của dàn ý: true = ngôi "tôi", false = ngôi thứ ba, null = dàn ý không nói rõ. */
export function lifeNarratorFirstPerson(outline: string): boolean | null {
  const narratorLine = outline.normalize(UNICODE_FORM).match(NARRATOR_LINE)?.[1]?.toLowerCase();
  if (!narratorLine) {
    return null;
  }

  if (THIRD_PERSON_HINT.test(narratorLine)) {
    return false;
  }

  const isFirstPerson = FIRST_PERSON_HINT.test(narratorLine);

  return isFirstPerson ? true : null;
}
