import { RIVAL_CO_BAC, RIVAL_DECIMAL_FACTOR, RIVAL_COMMAND_OPENING, RIVAL_CTA_MARKS_LIMIT, RIVAL_CTA_PHRASE, RIVAL_EARLY_SECONDS, RIVAL_FIRST_PERSON, RIVAL_GREETING, RIVAL_QUESTION_WORD, RIVAL_QUY_VI, RIVAL_REFLECTION_PHRASE, RIVAL_SECONDS_PER_MINUTE, RIVAL_SHOCK_PHRASE, RIVAL_SPEECH_VERB, RIVAL_THIRD_PERSON } from "./constants/life-rival.constant";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { RivalNarration } from "./enums/RivalNarration.enum";
import type { TimedReferenceCue } from "./life-reference";
import { AUDIENCE_TERM, LIFE_RIVAL_OPENING_SECONDS, QUESTION_MARK, RIVAL_QUESTION_WINDOW_CHARS, RIVAL_QUOTE_WINDOW_CHARS, SPEECH_START } from "./life-rival-opening";

/** Số đo không dùng AI của một video đối thủ. */
export interface RivalMeasure {
  /** Tổng số từ phụ đề. */
  wordsTotal: number;
  /** Số từ mỗi phút theo thời lượng video, làm tròn 1 chữ số. */
  wordsPerMinute: number;
  /** Số lần xưng "tôi" trong 3 phút đầu. */
  firstPersonEarly: number;
  /** Số lần nêu "bà/ông <Tên>" trong 3 phút đầu. */
  thirdPersonEarly: number;
  /** Số lần xưng "tôi" cả bài. */
  firstPersonTotal: number;
  /** Số lần nêu "bà/ông <Tên>" cả bài. */
  thirdPersonTotal: number;
  /** Ngôi kể chủ đạo. */
  narration: RivalNarration;
  /** Số lần gọi "quý vị". */
  quyViCount: number;
  /** Số lần gọi "cô bác". */
  coBacCount: number;
  /** Phút chào kênh đầu tiên; null khi không có. */
  greetingMinute: number | null;
  /** Các phút kêu gọi đăng ký/like đầu tiên. */
  ctaMinutes: number[];
  /** Kiểu mở theo 75 giây đầu; null khi không khớp kiểu nào. */
  openingStyle: OpeningStyle | null;
}

/** Số lần xưng ngôi nhất và nêu ngôi ba trong một đoạn. */
interface PersonCounts {
  /** Số lần xưng "tôi". */
  first: number;
  /** Số lần nêu "bà/ông <Tên>". */
  third: number;
}

/** Đầu vào đo một video. */
export interface RivalMeasureInput {
  /** Cue phụ đề đã khử lặp. */
  cues: readonly TimedReferenceCue[];
  /** Thời lượng video theo metadata (giây). */
  durationSeconds: number;
}

/** Số lần `pattern` (cờ g) khớp trong `text`. */
function countMatches(text: string, pattern: RegExp): number {
  const matches = text.match(pattern);

  return matches ? matches.length : 0;
}

/** Làm tròn một chữ số thập phân. */
function roundOneDecimal(value: number): number {
  return Math.round(value * RIVAL_DECIMAL_FACTOR) / RIVAL_DECIMAL_FACTOR;
}

/** Giây sang phút, một chữ số thập phân. */
function toMinutes(seconds: number): number {
  return roundOneDecimal(seconds / RIVAL_SECONDS_PER_MINUTE);
}

/** Số từ của văn bản. */
export function countWords(text: string): number {
  const words = text.split(/\s+/).filter(Boolean);

  return words.length;
}

/** Nối văn bản các cue bằng dấu cách. */
function joinText(cues: readonly TimedReferenceCue[]): string {
  const texts = cues.map(cue => cue.text);

  return texts.join(" ");
}

/** Văn bản các cue bắt đầu trong LIFE_RIVAL_OPENING_SECONDS giây đầu. */
export function rivalOpeningText(cues: readonly TimedReferenceCue[]): string {
  const opening = cues.filter(cue => cue.startSeconds < LIFE_RIVAL_OPENING_SECONDS);

  return joinText(opening);
}

/** Có lời chào kênh trong đoạn đầu. */
function hasGreeting(head: string): boolean {
  return RIVAL_GREETING.test(head);
}

/** Chào kênh và câu hỏi gọi khán giả cùng nằm trong cửa sổ đầu bài. */
function isChannelQuestion(opening: string): boolean {
  const head = opening.slice(0, RIVAL_QUESTION_WINDOW_CHARS);
  const asksQuestion = head.includes(QUESTION_MARK) || RIVAL_QUESTION_WORD.test(head);
  const asksAudience = asksQuestion && AUDIENCE_TERM.test(head);

  return hasGreeting(head) && asksAudience;
}

/** Câu mở là thoại gắt: có dấu mở thoại, động từ nói kèm hai chấm hoặc lệnh gọi thẳng người nghe. */
function isQuote(opening: string): boolean {
  const head = opening.slice(0, RIVAL_QUOTE_WINDOW_CHARS);

  return SPEECH_START.test(head) || RIVAL_SPEECH_VERB.test(head) || RIVAL_COMMAND_OPENING.test(head);
}

/** Phân loại 75 giây đầu vào bốn kiểu mở của đối thủ bằng heuristic theo cụm; không khớp trả null. */
export function classifyRivalOpening(opening: string): OpeningStyle | null {
  if (isChannelQuestion(opening)) {
    return OpeningStyle.RIVAL_CHANNEL_QUESTION;
  }
  if (isQuote(opening)) {
    return OpeningStyle.RIVAL_QUOTE;
  }
  if (RIVAL_SHOCK_PHRASE.test(opening)) {
    return OpeningStyle.RIVAL_SHOCK_SUMMARY;
  }
  if (RIVAL_REFLECTION_PHRASE.test(opening)) {
    return OpeningStyle.RIVAL_REFLECTION;
  }

  return null;
}

/** Ngôi kể theo 3 phút đầu; hoà thì theo cả bài; hoà tiếp thì ngôi nhất. */
function chooseNarration(early: PersonCounts, total: PersonCounts): RivalNarration {
  if (early.first !== early.third) {
    return early.third > early.first ? RivalNarration.THIRD : RivalNarration.FIRST;
  }

  return total.third > total.first ? RivalNarration.THIRD : RivalNarration.FIRST;
}

/** Phút của cue đầu tiên khớp `pattern`; null khi không có. */
function firstMinute(cues: readonly TimedReferenceCue[], pattern: RegExp): number | null {
  const found = cues.find(cue => pattern.test(cue.text));

  return found ? toMinutes(found.startSeconds) : null;
}

/** Các phút kêu gọi đăng ký/like đầu tiên, tối đa RIVAL_CTA_MARKS_LIMIT. */
function ctaMinutes(cues: readonly TimedReferenceCue[]): number[] {
  const marks = cues.filter(cue => RIVAL_CTA_PHRASE.test(cue.text));
  const minutes = marks.map(cue => toMinutes(cue.startSeconds));

  return minutes.slice(0, RIVAL_CTA_MARKS_LIMIT);
}

/** Đo ngôi kể, gọi khán giả, chào kênh, CTA và kiểu mở của một video từ phụ đề. */
export function measureRivalTranscript({ cues, durationSeconds }: RivalMeasureInput): RivalMeasure {
  const full = joinText(cues);
  const earlyCues = cues.filter(cue => cue.startSeconds < RIVAL_EARLY_SECONDS);
  const early = joinText(earlyCues);
  const wordsTotal = countWords(full);
  const durationMinutes = durationSeconds / RIVAL_SECONDS_PER_MINUTE;
  const earlyCounts = { first: countMatches(early, RIVAL_FIRST_PERSON), third: countMatches(early, RIVAL_THIRD_PERSON) };
  const totalCounts = { first: countMatches(full, RIVAL_FIRST_PERSON), third: countMatches(full, RIVAL_THIRD_PERSON) };

  return {
    wordsTotal,
    wordsPerMinute: roundOneDecimal(wordsTotal / durationMinutes),
    firstPersonEarly: earlyCounts.first,
    thirdPersonEarly: earlyCounts.third,
    firstPersonTotal: totalCounts.first,
    thirdPersonTotal: totalCounts.third,
    narration: chooseNarration(earlyCounts, totalCounts),
    quyViCount: countMatches(full, RIVAL_QUY_VI),
    coBacCount: countMatches(full, RIVAL_CO_BAC),
    greetingMinute: firstMinute(cues, RIVAL_GREETING),
    ctaMinutes: ctaMinutes(cues),
    openingStyle: classifyRivalOpening(rivalOpeningText(cues)),
  };
}
