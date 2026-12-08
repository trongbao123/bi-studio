import type { Cue } from "./text";
import { NARRATOR, stripTags, type Script, type Turn } from "./voice-cast";

type DialogueCandidate = { turnIndex: number; quote: string; start: number };
type ChooseDialogue = (quotes: string[]) => Promise<string>;

const MAX_QUOTE_WORDS = 75;
const MAX_HOOK_SCORE_SECONDS = 30;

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

function openingFor(script: Script, line: DialogueCandidate): { quote: string; script: Script } {
  const quote = line.quote;
  const turn = script.turns[line.turnIndex];
  const text = stripTags(turn.text).normalize("NFC");
  const remainder = [text.slice(0, line.start), text.slice(line.start + quote.length)]
    .map(part => part.replace(/^[\s“”"–—-]+|[\s“”"–—-]+$/gu, ""))
    .filter(part => spokenWords(part))
    .map(part => ({ ...turn, text: part }));
  const opening: Turn = { ...turn, text: `${quote} <long pause>` };
  const turns = [opening, ...script.turns.slice(0, line.turnIndex), ...remainder, ...script.turns.slice(line.turnIndex + 1)];
  return { quote, script: { ...script, turns } };
}

/** Move one source utterance into the opening. The rest of the recording follows its original order. */
export async function directLifeOpening(script: Script, original: string, choose: ChooseDialogue): Promise<{ quote: string; script: Script }> {
  const candidates = dialogueCandidates(script, original);
  if (!candidates.length) throw new Error("Đạo diễn giọng chưa xác minh được câu thoại mở đầu trong chương.");
  const first = candidates[0];
  const quotes = [...new Set(candidates.map((line) => line.quote))];
  const quote = quotes.length === 1 ? first.quote : await choose(quotes);
  const line = candidates.find((candidate) => candidate.quote === quote);
  if (!line) throw new Error("Lời thoại đạo diễn chọn không khớp nguyên văn chương.");
  return openingFor(script, line);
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
