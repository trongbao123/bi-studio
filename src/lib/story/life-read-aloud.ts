import { LIFE_SECOND_EVENT_CHARS } from "./life-teaser";
import { bridgeStopWords } from "./life-teaser-lexicon";
import { containsTerm, normalizedWords, normalizeText, sentencesOf } from "./life-teaser-text";

/** Một lượt chỉnh cách kể có thể gọn đi, nhưng phải giữ phần lớn cảnh gốc. */
const MIN_REVISED_LENGTH_RATIO = 0.6;

/** Phần đầu thân không phải chỗ để Writer viết thêm một cảnh. */
const MAX_REVISED_LENGTH_RATIO = 1.5;

/** Khi kể lại một câu có nội dung, ít nhất một nửa từ mang nghĩa phải liên hệ được với nguồn. */
const MIN_SHARED_TERM_RATIO = 0.5;

/** Câu cảm thán rất ngắn có thể thay hoàn toàn khi đổi từ văn viết sang văn nói. */
const MIN_FACT_TERMS = 3;

/** Từ viết hoa ở giữa lời kể, bao gồm tên người đi sau cách xưng hô. */
const NAMED_REFERENT = /(?<=\p{Ll}[ \t])\p{Lu}\p{Ll}+(?:[ \t]+\p{Lu}\p{Ll}+)*/gu;

/** Lời trực tiếp trong ngoặc kép hoặc trên dòng gạch thoại. */
const SPEECH_TURNS = /[“"]([^”"\n]+)[”"]|^[ \t]*[—–-][ \t]+([^\n]+)/gmu;

/** Bỏ qua dấu câu trong ngoặc kép chưa đóng; giữ lại nguyên CRLF và dấu ngăn đoạn ở đuôi. */
const OPENING_BOUNDARIES = /“[^”]*(?:”|$)|"[^"]*(?:"|$)|[.!?…]+|\r?\n[ \t]*\r?\n/gu;

/** Prefix có điểm ngắt an toàn trong đoạn đầu thân; phần còn lại luôn lấy trực tiếp từ bản ban đầu. */
export function readAloudBodyOpening(body: string): string {
  if (body.length <= LIFE_SECOND_EVENT_CHARS) {
    return body;
  }

  const preview = body.slice(0, LIFE_SECOND_EVENT_CHARS);
  const ends: number[] = [];
  for (const match of preview.matchAll(OPENING_BOUNDARIES)) {
    const token = match[0];
    if (/^\s/u.test(token)) {
      ends.push(match.index);
      continue;
    }

    const end = match.index + token.length;
    const isQuote = /^[“"]/u.test(token);
    const endsSentence = !isQuote || /[.!?…][”"]$/u.test(token);
    if (endsSentence && /\s/u.test(body.charAt(end))) {
      ends.push(end);
    }
  }

  const boundary = ends.at(-1) ?? 0;
  const opening = body.slice(0, boundary).trimEnd();

  return opening;
}

/** Nguồn của từng câu đọc lại là đầu thân thật; trailer có thể kể thay một dữ kiện lý lịch. */
type ReadAloudEvidence = {
  /** Đoạn mà Writer có quyền sửa. */
  original: string;
  /** Đầu thân Writer đề xuất. */
  revised: string;
  /** Lời dẫn cuối cùng giúp người nghe đã biết những gì. */
  trailer: string;
};

/** Các lời đối đáp được so theo từ mang nghĩa để vẫn cho phép đổi cách nói. */
function dialogueTurns(text: string): string[] {
  const turns = [...text.matchAll(SPEECH_TURNS)].map(match => match[1] ?? match[2]);

  return turns;
}

/** Chỉ dùng để phát hiện một câu hoặc lượt thoại tách hẳn khỏi nội dung nguồn. */
function sharedTermRatio(claim: Set<string>, evidence: Set<string>): number {
  if (!claim.size) {
    return 1;
  }

  const shared = [...claim].filter(word => evidence.has(word));
  const share = shared.length / claim.size;

  return share;
}

/** Mỗi câu mới cần có bằng chứng ở cảnh cũ, và diễn biến cũ phải còn nghe được sau khi chuyển giọng. */
function keepsSourceEvents({ original, revised, trailer }: ReadAloudEvidence): boolean {
  const stopWords = bridgeStopWords();
  const terms = (text: string) => {
    const words = normalizedWords(text).filter(word => !stopWords.has(word));
    const distinct = new Set(words);

    return distinct;
  };
  const supported = (claim: Set<string>, evidence: Set<string>) => claim.size < MIN_FACT_TERMS || sharedTermRatio(claim, evidence) >= MIN_SHARED_TERM_RATIO;
  const originalTerms = terms(original);
  const spoken = trailer + " " + revised;
  const spokenTerms = terms(spoken);
  const grounded = sentencesOf(revised).every(sentence => supported(terms(sentence), originalTerms));
  const retained = sentencesOf(original).every(sentence => supported(terms(sentence), spokenTerms));
  if (!grounded || !retained) {
    return false;
  }

  const originalTurns = dialogueTurns(original).map(terms);
  const revisedTurns = dialogueTurns(revised).map(terms);
  const matchesTurn = (claim: Set<string>, turns: Set<string>[]) =>
    turns.some(turn => sharedTermRatio(claim, turn) >= MIN_SHARED_TERM_RATIO);
  const groundedSpeech = revisedTurns.every(turn => matchesTurn(turn, originalTurns));
  const retainedSpeech = originalTurns.every(turn => matchesTurn(turn, revisedTurns));

  return groundedSpeech && retainedSpeech;
}

/** Guard chống rút gọn mất cảnh, thêm nhân vật/tình tiết hoặc đổi ý cả lượt thoại trong lúc chỉnh giọng. */
export function preservesReadAloudFacts(reading: ReadAloudEvidence): boolean {
  const { original, revised } = reading;
  const ratio = revised.length / original.length;
  if (ratio < MIN_REVISED_LENGTH_RATIO || ratio > MAX_REVISED_LENGTH_RATIO) {
    return false;
  }

  const source = normalizeText(original);
  const claimedNames = revised.match(NAMED_REFERENT) ?? [];
  if (claimedNames.some(name => !containsTerm(source, name))) {
    return false;
  }

  return keepsSourceEvents(reading);
}
