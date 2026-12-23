import { UNICODE_FORM } from "@/lib/story/life-promise";
import { RIVAL_GREETING } from "@/lib/story/constants/life-rival.constant";
import { NARRATOR, stripTags, type Turn } from "./voice-cast";

const GREETING_START = /^(?:mến\s+chào|(?:(?:xin|thân|kính|trân\s+trọng)\s+){0,2}chào\s+(?:mừng\s+)?(?:tất\s+cả\s+)?(?:(?:quý|các)\s+(?:vị|bạn|cô|bác|anh|chị|khán|thính)|cô\s+bác|bà\s+con|anh\s+chị))/iu;

const GREETING_AUDIENCE = /(?<!\p{L})(?:quý|cô\s+bác|anh\s+chị|các\s+bạn|bà\s+con|kênh)(?!\p{L})/iu;

const GREETING_INVITATION = /(?<!\p{L})(?:lắng\s+nghe|cùng\s+nghe|đang\s+nghe|theo\s+dõi|xin\s+(?:được\s+)?(?:gửi|gởi)|mời|đến\s+với|chào)(?!\p{L})/iu;

const NOT_GREETING = /[“"«?]/u;

const SENTENCE = /[\s\S]*?(?:[.!?…]+(?:[»”"'’)\]]|\s+[»”])*(?=\s|$)|$)\s*/gu;

const LEADING_QUOTE = /^(?:“[^”]*”|«[^»]*»|"[^"]*")\s*/u;

const QUOTED_SPEECH = /“[^”]*”|«[^»]*»|"[^"]*"|^\s*[—–-].*$/gmu;

const TRAILING_MARKS = /^(?:[.!?…,;:”»'’)\]"]|\s+[»”])*/u;

const PARAGRAPH_BREAK = /\n\s*\n/u;

interface OpeningBlock {
  story: string;
  lifted: string | null;
}

interface GreetingSplit {
  greeting: string;
  rest: string;
}

/** Đầu vào dời lời chào trong kịch bản phân vai. */
export interface GreetingMove {
  /** Kịch bản đã xếp thứ tự mở đầu. */
  turns: Turn[];
  /** Lời đọc gốc của chương, còn nguyên ngắt đoạn và dấu thoại. */
  original: string;
  /** Câu đã nhấc lên đầu; null khi không nhấc. */
  lifted: string | null;
}

interface ChapterGreeting {
  greeting: string;
  story: string;
}

interface CutScript {
  body: Turn[];
  greeter: Turn;
}

interface Boundary {
  turn: number;
  end: number;
  letters: number;
}

function lettersOf(text: string): string {
  return text.normalize(UNICODE_FORM).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function letterCount(text: string): number {
  return lettersOf(text).length;
}

function isGreetingFollowUp(sentence: string): boolean {
  if (NOT_GREETING.test(sentence)) {
    return false;
  }

  const invites = GREETING_AUDIENCE.test(sentence) && GREETING_INVITATION.test(sentence);

  return invites || RIVAL_GREETING.test(sentence);
}

/**
 * Tách lời chào kênh đứng đầu văn bản.
 * @param text - lời đọc
 * @returns lời chào (có thể rỗng) và phần còn lại
 */
export function splitLeadGreeting(text: string): GreetingSplit {
  const trimmed = text.trim();
  if (!GREETING_START.test(trimmed)) {
    return { greeting: "", rest: trimmed };
  }

  const sentences = Array.from(trimmed.matchAll(SENTENCE), ([sentence]) => sentence).filter(Boolean);
  const bodyStart = sentences.findIndex((sentence, index) => index > 0 && !isGreetingFollowUp(sentence));
  const greetingSentences = bodyStart < 0 ? sentences : sentences.slice(0, bodyStart);
  const length = greetingSentences.join("").length;
  const greeting = trimmed.slice(0, length).trim();
  const rest = trimmed.slice(length).trim();

  return { greeting, rest };
}

function chapterGreeting(original: string): ChapterGreeting {
  const trimmed = original.trim();
  const quote = LEADING_QUOTE.exec(trimmed)?.[0] ?? "";
  const { greeting, rest } = splitLeadGreeting(trimmed.slice(quote.length));
  const story = `${quote}${rest}`;

  return { greeting, story };
}

function openingBlockLetters({ story, lifted }: OpeningBlock): number {
  const remaining = lifted ? story.replace(lifted, "") : story;
  const paragraphs = remaining.split(PARAGRAPH_BREAK).filter((part) => letterCount(part) > 0);
  const narrated = paragraphs.findIndex((part) => letterCount(part.replace(QUOTED_SPEECH, "")) > 0);
  const block = narrated < 0 ? paragraphs : paragraphs.slice(0, narrated + 1);

  const opening = block.join("");

  return letterCount(opening);
}

interface LetterCut {
  text: string;
  count: number;
}

function splitAfterLetters({ text, count }: LetterCut): [string, string] {
  if (count <= 0) {
    return ["", text];
  }

  const letter = Array.from(text.matchAll(/[\p{L}\p{N}]/gu)).at(count - 1);
  if (!letter) {
    return [text, ""];
  }

  const afterLetter = letter.index + letter[0].length;
  const marks = TRAILING_MARKS.exec(text.slice(afterLetter))?.[0] ?? "";
  const end = afterLetter + marks.length;

  const head = text.slice(0, end);
  const tail = text.slice(end);

  return [head, tail];
}

interface GreetingCut {
  turns: readonly Turn[];
  greeting: string;
}

interface LetterRange {
  turn: Turn;
  text: string;
  from: number;
  to: number;
  covered: boolean;
}

function withoutLetters({ turn, text, from, to, covered }: LetterRange): Turn[] {
  if (!covered) {
    return [turn];
  }

  const [head] = splitAfterLetters({ text, count: from });
  const [, tail] = splitAfterLetters({ text, count: to });
  const pieces = [head, tail].map((piece) => piece.trim());
  const kept = pieces.filter((piece) => letterCount(piece) > 0);

  return kept.map((piece) => ({ ...turn, text: piece }));
}

function cutGreeting({ turns, greeting }: GreetingCut): CutScript | null {
  const texts = turns.map((turn) => stripTags(turn.text).normalize(UNICODE_FORM));
  const counts = texts.map(letterCount);
  const textBefore = texts.map((_, index) => texts.slice(0, index).join(""));
  const starts = textBefore.map(letterCount);
  const spoken = texts.map(lettersOf).join("");
  const target = lettersOf(greeting);
  const from = spoken.indexOf(target);
  const to = from + target.length;
  const isCovered = (index: number) => starts[index] < to && starts[index] + counts[index] > from;
  const covered = turns.filter((_, index) => isCovered(index));
  const isNarrated = from >= 0 && covered.every((turn) => turn.speaker === NARRATOR);
  if (!isNarrated) {
    return null;
  }

  const ranges = turns.map((turn, index) => ({ turn, text: texts[index], from: from - starts[index], to: to - starts[index], covered: isCovered(index) }));
  const body = ranges.flatMap(withoutLetters);

  return { body, greeter: covered[0] };
}

type Sentence = Omit<Boundary, "letters"> & {
  size: number;
};

interface TurnText {
  text: string;
  turn: number;
}

function sentencesIn({ text, turn }: TurnText): Sentence[] {
  const matches = [...text.matchAll(SENTENCE)];
  const sentences = matches.map((match) => ({ turn, end: match.index + match[0].length, size: letterCount(match[0]) }));

  return sentences.filter((sentence) => sentence.size > 0);
}

interface BoundaryRange {
  turns: readonly Turn[];
  from: number;
}

function boundariesOf({ turns, from }: BoundaryRange): Boundary[] {
  const sentences = turns.flatMap((turn, index) => (index < from ? [] : sentencesIn({ text: turn.text, turn: index })));
  const boundaries: Boundary[] = [];
  let letters = 0;
  for (const { turn, end, size } of sentences) {
    letters += size;
    boundaries.push({ turn, end, letters });
  }

  return boundaries;
}

/**
 * Lời chào kênh của người dẫn ở đầu chương được chuyển xuống sau đoạn mở đầu, để câu thoại và phần dẫn đọc liền nhau.
 * Chữ chỉ đổi chỗ: không mất, không lặp.
 * @param move - kịch bản và lời đọc gốc
 * @returns kịch bản mới; giữ nguyên khi chương không mở bằng lời chào
 */
export function deferGreeting({ turns, original, lifted }: GreetingMove): Turn[] {
  const { greeting, story } = chapterGreeting(original);
  const cutScript = greeting ? cutGreeting({ turns, greeting }) : null;
  if (!cutScript) {
    return turns;
  }

  const { body, greeter } = cutScript;
  const from = lifted ? 1 : 0;
  const target = openingBlockLetters({ story, lifted });
  const distance = (boundary: Boundary) => Math.abs(boundary.letters - target);
  const cut = boundariesOf({ turns: body, from }).sort((left, right) => distance(left) - distance(right)).at(0);
  if (!cut) {
    return turns;
  }

  const source = body[cut.turn];
  const pieces = [source.text.slice(0, cut.end), greeting, source.text.slice(cut.end)];
  const speakers = [source, greeter, source];
  const inserted = pieces.flatMap((piece, index) => (piece.trim() ? [{ ...speakers[index], text: piece.trim() }] : []));
  const before = body.slice(0, cut.turn);
  const after = body.slice(cut.turn + 1);

  return [...before, ...inserted, ...after];
}
