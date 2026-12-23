import { deferGreeting, splitLeadGreeting } from "./life-greeting";
import type { Cue } from "./text";
import { NARRATOR, stripTags, type Script, type Turn } from "./voice-cast";

type DialogueCandidate = { turnIndex: number; quote: string; start: number };
type ChooseDialogue = (quotes: string[]) => Promise<string>;

const MAX_QUOTE_WORDS = 75;
export const MAX_HOOK_SCORE_SECONDS = 30;

/** Lời đọc mở bằng dấu thoại hoặc gạch đầu dòng. */
const SPEECH_OPENING = /^(?:[“"«]|[—–-]\s*)/u;

/** Câu thoại đứng đầu lời đọc, trong ngoặc hoặc sau gạch đầu dòng. */
const OPENING_SPEECH = /^(?:[“"«]\s*([^”"»]+?)\s*[”"»]|[—–-]\s*([^.!?…\n]+[.!?…]*))/u;

/** Lời dẫn còn chờ câu thoại theo sau: rút câu đó đi thì lời dẫn bị cụt. */
const DANGLING_LEAD_IN = /(?:[:,]|(?:nói|hỏi|quát|đáp|thốt lên|thì thầm|gằn giọng|hét)(?: rằng)?)$/iu;

/** Lời kể nhắc ngược tới câu thoại vừa đứng trước nó. */
const BACK_REFERENCE = /^(?:Câu nói|Câu|Lời)(?!\p{L})[^.!?…]{0,40}?\s(?:ấy|đó)(?!\p{L})/u;

/** Dấu thoại và khoảng trắng bao quanh phần lời còn lại. */
const QUOTE_EDGES = /^[\s“”"«»–—-]+|[\s“”"«»–—-]+$/gu;

const spokenWords = (text: string) => stripTags(text).normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function dialogueCandidates(script: Script, original: string): DialogueCandidate[] {
  const source = original.normalize("NFC").replace(/\s+/gu, " ");
  const candidates: DialogueCandidate[] = [];
  for (const [turnIndex, turn] of script.turns.entries()) {
    const text = stripTags(turn.text).normalize("NFC");
    const quotations: string[] = [];
    for (const match of text.matchAll(/[“"]([^”"\n]+)[”"]/gu)) {
      const introduction = text.slice(0, match.index).trim();
      if (turn.speaker === NARRATOR && introduction && !/(?:nói|hỏi|quát|đáp|thốt lên|thì thầm|gằn giọng|hét)(?: rằng)?[:,]?$/iu.test(introduction)) continue;
      quotations.push(match[1]);
    }
    if (!quotations.length && (turn.speaker !== NARRATOR || /^[-–—]\s/u.test(text))) quotations.push(text.replace(/^[-–—]\s*/u, ""));
    for (const quote of quotations) {
      if (!source.includes(quote) || quote.split(/\s+/u).length > MAX_QUOTE_WORDS || !spokenWords(quote)) continue;
      candidates.push({ turnIndex, quote, start: text.indexOf(quote) });
    }
  }
  return candidates;
}

/** Câu thoại rời khỏi chỗ cũ mà câu dẫn trước hoặc lời nhắc sau nó không bị cụt. */
function isLiftable(script: Script, line: DialogueCandidate): boolean {
  const spokenText = (turn: Turn | undefined) => stripTags(turn?.text ?? "").normalize("NFC");
  const text = spokenText(script.turns[line.turnIndex]);
  const head = text.slice(0, line.start).replace(QUOTE_EDGES, "");
  const tail = text.slice(line.start + line.quote.length).replace(QUOTE_EDGES, "");
  const before = head || spokenText(script.turns[line.turnIndex - 1]).replace(QUOTE_EDGES, "");
  const after = tail || spokenText(script.turns[line.turnIndex + 1]).replace(QUOTE_EDGES, "");

  return !DANGLING_LEAD_IN.test(before) && !BACK_REFERENCE.test(after);
}

/** Câu thoại chương đã tự đặt ở đầu (sau lời chào); null khi chương không mở bằng thoại. */
function naturalOpeningQuote(original: string): string | null {
  const { rest } = splitLeadGreeting(original);
  if (!SPEECH_OPENING.test(rest)) {
    return null;
  }

  const match = OPENING_SPEECH.exec(rest);
  const [firstLine] = rest.split("\n");
  // Nhóm 1 là thoại trong ngoặc, nhóm 2 là thoại gạch đầu dòng; thiếu dấu đóng thì lấy cả dòng đầu.
  const speech = match?.slice(1).find(Boolean);

  return speech ?? firstLine;
}

function openingFor(script: Script, line: DialogueCandidate): { quote: string; script: Script } {
  const quote = line.quote;
  const turn = script.turns[line.turnIndex];
  const text = stripTags(turn.text).normalize("NFC");
  const around = [text.slice(0, line.start), text.slice(line.start + quote.length)];
  const trimmed = around.map((part) => part.replace(QUOTE_EDGES, ""));
  const spoken = trimmed.filter(spokenWords);
  const remainder = spoken.map((part) => ({ ...turn, text: part }));
  const opening: Turn = { ...turn, text: `${quote} <long pause>` };
  const turns = [opening, ...script.turns.slice(0, line.turnIndex), ...remainder, ...script.turns.slice(line.turnIndex + 1)];
  return { quote, script: { ...script, turns } };
}

/** Phần mở đầu đã đạo diễn. */
export type DirectedOpening = {
  /** Câu thoại mở video. */
  quote: string;
  /** Kịch bản theo đúng thứ tự sẽ đọc. */
  script: Script;
  /** true khi chương tự mở bằng câu thoại này, không nhấc từ chỗ khác. */
  isNatural?: boolean;
};

/** Giữ nguyên thứ tự chương đã tự mở bằng thoại, chỉ dời lời chào đứng đầu. */
function naturalOpening(script: Script, original: string, quote: string): DirectedOpening {
  const from = script.turns.findIndex((turn) => spokenWords(turn.text));
  const turns = deferGreeting({ turns: script.turns, from, original, lifted: null });

  return { quote, script: { ...script, turns }, isNatural: true };
}

/** Nhấc một câu thoại rút đi được lên đầu; null khi câu nào rút đi văn cũng cụt. */
async function liftedOpening(script: Script, original: string, choose: ChooseDialogue): Promise<DirectedOpening | null> {
  const found = dialogueCandidates(script, original);
  if (!found.length) throw new Error("Đạo diễn giọng chưa xác minh được câu thoại mở đầu trong chương.");

  const candidates = found.filter((line) => isLiftable(script, line));
  if (!candidates.length) return null;

  const first = candidates[0];
  const quotes = [...new Set(candidates.map((line) => line.quote))];
  const quote = quotes.length === 1 ? first.quote : await choose(quotes);
  const line = candidates.find((candidate) => candidate.quote === quote);
  if (!line) throw new Error("Lời thoại đạo diễn chọn không khớp nguyên văn chương.");

  const opening = openingFor(script, line);
  const turns = deferGreeting({ turns: opening.script.turns, from: 1, original, lifted: quote });

  return { quote, script: { ...opening.script, turns } };
}

/**
 * Chương đã mở bằng thoại thì giữ nguyên; chưa thì nhấc một câu nguyên văn lên đầu. Lời chào kênh đứng đầu được
 * chuyển xuống sau đoạn mở đầu.
 */
export async function directLifeOpening(script: Script, original: string, choose: ChooseDialogue): Promise<DirectedOpening | null> {
  const natural = naturalOpeningQuote(original);
  if (natural) {
    return naturalOpening(script, original, natural);
  }

  return liftedOpening(script, original, choose);
}

/** Mọi bản truyện-đã-rút-câu-mở khả dĩ (một bản cho mỗi câu thoại ứng viên) — để nhận ra khoá cache Đạo diễn cũ đã sinh từ câu mở nào, không cần gọi AI. */
export function openingVariantScripts(script: Script, original: string): Script[] {
  const seen = new Set<string>();
  return dialogueCandidates(script, original).filter((line) => !seen.has(line.quote) && seen.add(line.quote)).map((line) => openingFor(script, line).script);
}

/** Mốc kết nhạc mở đầu lấy từ cue của chính bản giọng đã dựng, tối đa 30 giây. */
export function measuredHookSeconds(quote: string, cues: Cue[]): number {
  const expected = spokenWords(quote);
  let prefix = "";
  for (const cue of cues) {
    prefix += spokenWords(cue.text);
    if (prefix === expected) return Math.min(MAX_HOOK_SCORE_SECONDS, cue.end);
    if (!expected.startsWith(prefix)) break;
  }
  throw new Error("Phụ đề đầu bản đọc không khớp câu thoại đã duyệt.");
}
