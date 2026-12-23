import { RIVAL_GREETING } from "@/lib/story/constants/life-rival.constant";
import { NARRATOR, stripTags, type Turn } from "./voice-cast";

/** Lời chào kênh đứng đầu một đoạn lời đọc; "Chào mẹ!" của nhân vật không tính. */
const GREETING_START = /^(?:mến\s+chào|(?:xin\s+)?(?:kính\s+)?chào\s+(?:mừng\s+)?(?:quý|các\s+bạn|cô\s+bác|bà\s+con|anh\s+chị))/iu;

/** Một câu kèm dấu kết và dấu đóng thoại theo sau. */
const SENTENCE = /[^.!?…]*(?:[.!?…]+(?:\s*[»”"'’)\]])*|$)\s*/gu;

/** Ngăn cách hai đoạn văn của chương. */
const PARAGRAPH_BREAK = /\n\s*\n/u;

/** Lời đọc tách thành lời chào đầu và phần còn lại. */
type GreetingSplit = {
  /** Các câu chào đứng đầu; rỗng khi không mở bằng lời chào. */
  greeting: string;
  /** Phần còn lại. */
  rest: string;
};

/** Đầu vào dời lời chào trong kịch bản phân vai. */
export type GreetingMove = {
  /** Kịch bản đã xếp thứ tự mở đầu. */
  turns: Turn[];
  /** Vị trí lượt mang lời chào (sau câu được nhấc nếu có). */
  from: number;
  /** Lời đọc gốc của chương, còn nguyên ngắt đoạn. */
  original: string;
  /** Câu đã nhấc lên đầu; null khi không nhấc. */
  lifted: string | null;
};

/** Điểm cắt giữa hai câu của kịch bản. */
type Boundary = {
  /** Lượt chứa điểm cắt. */
  turn: number;
  /** Vị trí ký tự ngay sau câu trong lượt. */
  end: number;
  /** Số chữ cái và chữ số tính từ đầu thân tới điểm cắt. */
  letters: number;
};

/** Số chữ cái và chữ số nói được của văn bản. */
function letterCount(text: string): number {
  return text.normalize("NFC").replace(/[^\p{L}\p{N}]/gu, "").length;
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

  const sentences = Array.from(trimmed.matchAll(SENTENCE), ([sentence]) => sentence);
  // Câu đầu đã khớp GREETING_START; các câu chào nối tiếp ("Quý vị đang lắng nghe…") đi cùng nó.
  const bodyStart = sentences.findIndex((sentence, index) => index > 0 && !RIVAL_GREETING.test(sentence));
  const length = sentences.slice(0, bodyStart).join("").length;
  const greeting = trimmed.slice(0, length).trim();
  const rest = trimmed.slice(length).trim();

  return { greeting, rest };
}

/** Số chữ của đoạn mở đầu còn lại sau lời chào và câu đã nhấc. */
function openingParagraphLetters(original: string, lifted: string | null): number {
  const { rest } = splitLeadGreeting(original);
  const remaining = lifted ? rest.replace(lifted, "") : rest;
  const paragraph = remaining.split(PARAGRAPH_BREAK).find((part) => letterCount(part) > 0) ?? "";

  return letterCount(paragraph);
}

/** Một câu có chữ của kịch bản kèm vị trí trong lượt. */
type Sentence = Omit<Boundary, "letters"> & {
  /** Số chữ của riêng câu. */
  size: number;
};

/** Các câu có chữ của một lượt. */
function sentencesIn(text: string, turn: number): Sentence[] {
  const matches = [...text.matchAll(SENTENCE)];
  const sentences = matches.map((match) => ({ turn, end: match.index + match[0].length, size: letterCount(match[0]) }));

  return sentences.filter((sentence) => sentence.size > 0);
}

/** Mọi điểm cắt cuối câu của các lượt từ vị trí `from`. */
function boundariesOf(turns: readonly Turn[], from: number): Boundary[] {
  const sentences = turns.flatMap((turn, index) => (index < from ? [] : sentencesIn(turn.text, index)));
  const boundaries: Boundary[] = [];
  let letters = 0;
  for (const { turn, end, size } of sentences) {
    letters += size;
    boundaries.push({ turn, end, letters });
  }

  return boundaries;
}

/**
 * Lời chào kênh đang đứng đầu lượt `from` được chuyển xuống sau đoạn mở đầu, để câu thoại và phần dẫn đọc liền nhau.
 * Chữ chỉ đổi chỗ: không mất, không lặp.
 * @param move - kịch bản và vị trí lời chào
 * @returns kịch bản mới; giữ nguyên khi lượt đó không mở bằng lời chào
 */
export function deferGreeting({ turns, from, original, lifted }: GreetingMove): Turn[] {
  const greeted = turns[from];
  const split = greeted ? splitLeadGreeting(stripTags(greeted.text)) : null;
  if (!split?.greeting) {
    return turns;
  }

  const remainder = split.rest ? [{ ...greeted, text: split.rest }] : [];
  const body = [...turns.slice(0, from), ...remainder, ...turns.slice(from + 1)];
  const target = openingParagraphLetters(original, lifted);
  const distance = (boundary: Boundary) => Math.abs(boundary.letters - target);
  const [cut] = boundariesOf(body, from).sort((left, right) => distance(left) - distance(right));
  if (!cut) {
    return turns;
  }

  const source = body[cut.turn];
  const pieces = [source.text.slice(0, cut.end), split.greeting, source.text.slice(cut.end)];
  const speakers = [source, { ...greeted, speaker: NARRATOR }, source];
  const inserted = pieces.flatMap((piece, index) => (piece.trim() ? [{ ...speakers[index], text: piece.trim() }] : []));

  const before = body.slice(0, cut.turn);
  const after = body.slice(cut.turn + 1);

  return [...before, ...inserted, ...after];
}
