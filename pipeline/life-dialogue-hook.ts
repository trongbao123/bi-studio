import { deferGreeting, splitLeadGreeting } from "./life-greeting";
import type { Cue } from "./text";
import { NARRATOR, stripTags, type Script, type Turn } from "./voice-cast";

type DialogueCandidate = { turnIndex: number; quote: string; start: number };
type ChooseDialogue = (quotes: string[]) => Promise<string>;
interface ScriptLine { script: Script; line: DialogueCandidate }
interface NaturalOpening { script: Script; original: string; quote: string }
interface OpeningRequest { script: Script; original: string; choose: ChooseDialogue }

const MAX_QUOTE_WORDS = 75;
export const MAX_HOOK_SCORE_SECONDS = 30;

const SPEECH_OPENING = /^(?:[“"«]|[—–-]\s*)/u;

const OPENING_SPEECH = /^(?:“([^”]+)”|«([^»]+)»|"([^"]+)"|[—–-]\s*([^.!?…\n]+[.!?…]*))/u;

const QUOTATION = /[“"]([^”"\n]+)[”"]|«([^»\n]+)»/gu;

const DANGLING_LEAD_IN = /(?:[:,]|(?:nói|hỏi|quát|đáp|thốt lên|thì thầm|gằn giọng|hét)(?: rằng)?)$/iu;

const BACK_REFERENCE = /^(?:Câu nói|Câu|Lời)(?!\p{L})[^.!?…]{0,40}?\s(?:ấy|đó)(?!\p{L})/u;

const QUOTE_EDGES = /^[\s“”"«»–—-]+|[\s“”"«»–—-]+$/gu;

const spokenWords = (text: string) => stripTags(text).normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function dialogueCandidates(script: Script, original: string): DialogueCandidate[] {
  const source = original.normalize("NFC").replace(/\s+/gu, " ");
  const candidates: DialogueCandidate[] = [];
  for (const [turnIndex, turn] of script.turns.entries()) {
    const text = stripTags(turn.text).normalize("NFC");
    const quotations: string[] = [];
    for (const match of text.matchAll(QUOTATION)) {
      const introduction = text.slice(0, match.index).trim();
      if (turn.speaker === NARRATOR && introduction && !/(?:nói|hỏi|quát|đáp|thốt lên|thì thầm|gằn giọng|hét)(?: rằng)?[:,]?$/iu.test(introduction)) continue;

      const quoted = match.slice(1).find(Boolean) ?? "";
      quotations.push(quoted.trim());
    }
    if (!quotations.length && (turn.speaker !== NARRATOR || /^[-–—]\s/u.test(text))) quotations.push(text.replace(/^[-–—]\s*/u, ""));
    for (const quote of quotations) {
      if (!source.includes(quote) || quote.split(/\s+/u).length > MAX_QUOTE_WORDS || !spokenWords(quote)) continue;
      candidates.push({ turnIndex, quote, start: text.indexOf(quote) });
    }
  }
  return candidates;
}

function isLiftable({ script, line }: ScriptLine): boolean {
  const spokenText = (turn: Turn | undefined) => stripTags(turn?.text ?? "").normalize("NFC");
  const text = spokenText(script.turns[line.turnIndex]);
  const head = text.slice(0, line.start).replace(QUOTE_EDGES, "");
  const tail = text.slice(line.start + line.quote.length).replace(QUOTE_EDGES, "");
  const before = head || spokenText(script.turns[line.turnIndex - 1]).replace(QUOTE_EDGES, "");
  const after = tail || spokenText(script.turns[line.turnIndex + 1]).replace(QUOTE_EDGES, "");

  return !DANGLING_LEAD_IN.test(before) && !BACK_REFERENCE.test(after);
}

function naturalOpeningQuote(original: string): string | null {
  const { rest } = splitLeadGreeting(original);
  if (!SPEECH_OPENING.test(rest)) {
    return null;
  }

  const match = OPENING_SPEECH.exec(rest);
  const [firstLine] = rest.split("\n");
  const speech = match?.slice(1).find(Boolean)?.trim();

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
export interface DirectedOpening {
  /** Câu thoại mở video. */
  quote: string;
  /** Kịch bản theo đúng thứ tự sẽ đọc. */
  script: Script;
  /** true khi chương tự mở bằng câu thoại này, không nhấc từ chỗ khác. */
  isNatural?: boolean;
}

function naturalOpening({ script, original, quote }: NaturalOpening): DirectedOpening {
  const turns = deferGreeting({ turns: script.turns, original, lifted: null });

  return { quote, script: { ...script, turns }, isNatural: true };
}

async function liftedOpening({ script, original, choose }: OpeningRequest): Promise<DirectedOpening | null> {
  const found = dialogueCandidates(script, original);
  if (!found.length) throw new Error("Đạo diễn giọng chưa xác minh được câu thoại mở đầu trong chương.");

  const candidates = found.filter((line) => isLiftable({ script, line }));
  if (!candidates.length) return null;

  const first = candidates[0];
  const quotes = [...new Set(candidates.map((line) => line.quote))];
  const quote = quotes.length === 1 ? first.quote : await choose(quotes);
  const line = candidates.find((candidate) => candidate.quote === quote);
  if (!line) throw new Error("Lời thoại đạo diễn chọn không khớp nguyên văn chương.");

  const opening = openingFor(script, line);
  const turns = deferGreeting({ turns: opening.script.turns, original, lifted: quote });

  return { quote, script: { ...opening.script, turns } };
}

/**
 * Chương đã mở bằng thoại thì giữ nguyên; chưa thì nhấc một câu nguyên văn lên đầu. Lời chào kênh đứng đầu được
 * chuyển xuống sau đoạn mở đầu.
 */
export async function directLifeOpening(script: Script, original: string, choose: ChooseDialogue): Promise<DirectedOpening | null> {
  const natural = naturalOpeningQuote(original);
  if (natural) {
    return naturalOpening({ script, original, quote: natural });
  }

  return liftedOpening({ script, original, choose });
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
