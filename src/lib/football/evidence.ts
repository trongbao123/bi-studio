import { z } from "zod";
import { UNSETTLED_WORDS } from "./constants/editorial.constant";
import {
  ASSERTIVE_WORDS, CLAIMED_WORDS, DONE_CLAIMS, EVENT_TIME, GUARDED_CLAIMS, MIN_BACKING_REPORTS, MIN_EVIDENCE_WORDS, OPEN_CLAIM_WORDS,
  PENDING_QUOTE_WORDS, SENSITIVE_BANTER, TRANSITION_CUES,
} from "./constants/evidence.constant";
import { normalizeQuote, normalizeQuoteText } from "./editorial-text";
import { SentenceKind } from "./enums/SentenceKind.enum";
import { SentenceState } from "./enums/SentenceState.enum";
import { anchorsOf, corpusOf, hasName, hasNumber, knownNames, mentionedNames, personNames, spelledParts, type Anchors, type Corpus, type SpokenNumber } from "./evidence-anchors";
import { wordPattern } from "./feed-text";
import type { GuardedClaim } from "./interfaces/GuardedClaim.interface";
import { sentenceSpans } from "./script-patch";

const verdictSchema = z.object({
  n: z.number().int(),
  kind: z.enum(SentenceKind),
  supported: z.boolean(),
  nonsense: z.boolean(),
  evidence: z.array(z.object({ source: z.string(), quote: z.string() })),
  fix: z.string(),
  note: z.string(),
});

/** Khuôn JSON của lượt soát: một mục cho mỗi câu được đánh số. */
export const footballAuditSchema = z.object({ sentences: z.array(verdictSchema) });

/** Trả lời của lượt soát cho một câu. */
export type SentenceVerdict = z.infer<typeof verdictSchema>;

/** Một bài (hay bảng FPL) đúng như lượt soát nhìn thấy. */
export interface EvidenceSource {
  /** Mã bài, hoặc mã nguồn FPL. */
  id: string;
  /** Chữ của bài như trong hồ sơ. */
  text: string;
}

/** Một câu cùng câu trả lời của lượt soát. */
export interface SentenceCase {
  /** Câu đang xét. */
  text: string;
  /** Trả lời cho câu này; thiếu nghĩa là chưa soát. */
  verdict: SentenceVerdict | undefined;
  /** Nguồn mà khối chứa câu được phép dẫn. */
  sources: readonly EvidenceSource[];
  /** Ngày phát và tên báo, luôn được coi là đã biết. */
  preamble: string;
  /** Câu thuộc tin không được đùa. */
  solemn?: boolean;
  /** Câu đã bị hỏi lại: mốc phút được nhận khi người làm nằm ở câu nguồn liền kề. */
  reasked?: boolean;
}

/** Kết luận của code. */
export interface Judgement {
  /** Đi tiếp, vá hay hỏi lại. */
  state: SentenceState;
  /** Câu thay thế, chỉ có nghĩa khi phải vá. */
  fix: string;
  /** Lý do chưa đạt. */
  note: string;
}

interface Proof {
  quotes: string[];
  cited: string;
}

interface Check {
  text: string;
  anchors: Anchors;
  proof: Proof;
  preamble: string;
  reasked?: boolean;
}

interface SourcedQuote {
  quote: string;
  source: EvidenceSource | undefined;
}

interface Anchored {
  anchors: Anchors;
  corpus: Corpus;
}

interface Cited {
  verdict: SentenceVerdict;
  sources: readonly EvidenceSource[];
}

interface Answered extends Cited {
  text: string;
  preamble: string;
  reasked?: boolean;
}

interface Quoted extends Cited {
  anchored: Pick<Check, "text" | "anchors">;
  preamble: string;
  reasked?: boolean;
}

const ELLIPSIS = /\.{3}|…/u;
const ASSERTIVE = wordPattern(ASSERTIVE_WORDS);
const CLAIMED = wordPattern(CLAIMED_WORDS);
const MINUTE = /phút (?:thứ )?(\d{1,3})/giu;
const MINUTE_PHRASE = /(?:\s*(?<!\p{L})(?:ở|tại|vào|đến))?(?<!\p{L})\s*phút (?:thứ )?\d{1,3}(?:,\s*)?/giu;
const QUESTION = /\?["”’)]*\s*$/u;
const SCORE_PAIR = /(?<![\d/.,])\d{1,2}\s?-\s?\d{1,2}(?![\d/-]|[.,]\d)/g;
const SENSITIVE = wordPattern(SENSITIVE_BANTER);
const TRANSITION = wordPattern(TRANSITION_CUES);
const OPEN_CLAIM = wordPattern(OPEN_CLAIM_WORDS);
const PENDING_QUOTE = wordPattern([...UNSETTLED_WORDS, ...PENDING_QUOTE_WORDS]);
const PROVEN: Judgement = { state: SentenceState.PROVEN, fix: "", note: "" };

function doubt(note: string): Judgement {
  return { state: SentenceState.DOUBT, fix: "", note };
}

function judgedBy(fault: string): Judgement {
  if (fault) {
    return doubt(fault);
  }

  return PROVEN;
}

function quoteFound({ quote, source }: SourcedQuote): boolean {
  const pieces = quote.split(ELLIPSIS).map((piece) => normalizeQuote(piece).toLowerCase()).filter(Boolean);
  const words = pieces.join(" ").split(" ");
  if (!source || words.length < MIN_EVIDENCE_WORDS) {
    return false;
  }

  const told = normalizeQuoteText(source.text).toLowerCase();

  return pieces.every((piece) => told.includes(piece));
}

function proofOf({ verdict, sources }: Cited): Proof | null {
  const claims = verdict.evidence.map(({ source, quote }) => ({ quote, source: sources.find((candidate) => candidate.id === source) }));
  const found = claims.filter(quoteFound);
  if (found.length === 0) {
    return null;
  }

  const articles = found.map((claim) => claim.source?.text ?? "");
  const distinct = new Set(articles);
  const cited = [...distinct].join("\n");
  const quotes = found.map((claim) => claim.quote);

  return { quotes, cited };
}

function mentioned({ anchors, corpus }: Anchored): boolean {
  const named = anchors.names.some((name) => hasName({ name, corpus }));
  const teamed = anchors.teams.some((team) => corpus.teams.has(team));

  return named || teamed;
}

function anonymous({ names, teams }: Anchors): boolean {
  return names.length + teams.length === 0;
}

function missingFacts({ anchors, proof, preamble }: Check): string {
  const corpus = corpusOf({ text: proof.cited, preamble });
  const names = anchors.names.filter((name) => !hasName({ name, corpus }));
  const teams = anchors.teams.filter((team) => !corpus.teams.has(team));
  const missing = [...names, ...teams];
  const listed = missing.join(", ");
  const fault = `Bài được dẫn không có: ${listed}.`;

  return listed && fault;
}

function scorelessNumbers(text: string): SpokenNumber[] {
  const unscored = text.replace(SCORE_PAIR, " ");
  const { numbers } = anchorsOf({ text: unscored, known: new Set() });

  return numbers;
}

function unquotedNumbers({ text, anchors, proof, preamble }: Check): string {
  const excerpt = proof.quotes.join("\n");
  const quoted = corpusOf({ text: excerpt, preamble });
  const { dates } = corpusOf({ text: proof.cited, preamble });
  const corpus = { ...quoted, dates };
  const claimed = anchors.teams.length >= 2 ? scorelessNumbers(text) : anchors.numbers;
  const numbers = claimed.filter((number) => !hasNumber({ number, corpus }));
  const listed = numbers.map((number) => number.value).join(", ");
  const fault = `Câu trích không chứa số: ${listed}. Trích đúng đoạn nêu số đó.`;

  return listed && fault;
}

function unfinishedClaim({ text, proof }: Check): string {
  const proves = (wanted: RegExp) => proof.quotes.some((quote) => wanted.test(quote) && !PENDING_QUOTE.test(quote));
  const asDone = (said: RegExp) => {
    const found = said.exec(text);

    const done = found !== null && !OPEN_CLAIM.test(text.slice(0, found.index));

    return done;
  };
  const unproven = ({ said, proof: wanted }: GuardedClaim) => asDone(said) && !proves(wanted);
  const labels = DONE_CLAIMS.filter(unproven).map((claim) => claim.label);
  const listed = labels.join(", ");
  const fault = `Câu nói "${listed}" đã xong nhưng câu trích không cho thấy việc đó đã xong.`;

  return listed && fault;
}

function minuteSpans({ quotes, reasked }: { quotes: string[]; reasked: boolean }): string[] {
  const perQuote = quotes.map((quote) => sentenceSpans(quote).map((span) => span.text));
  if (!reasked) {
    return perQuote.flat();
  }

  const windows = perQuote.flatMap((spans) => spans.map((span, at) => [span, spans[at + 1] ?? ""].join(" ")));

  return windows;
}

function misplacedMinute({ text, anchors, proof, reasked = false }: Check): string {
  const spans = minuteSpans({ quotes: proof.quotes, reasked });
  const holds = ({ span, minute }: { span: string; minute: number }) => {
    const corpus = corpusOf({ text: span });
    const about = anonymous(anchors) || mentioned({ anchors, corpus });

    return about && corpus.numbers.includes(minute);
  };
  const minutes = [...text.matchAll(MINUTE)].map((match) => Number(match[1]));
  const loose = minutes.filter((minute) => !spans.some((span) => holds({ span, minute })));
  const listed = loose.join(", ");
  const fault = `Không câu nguồn nào gắn phút ${listed} với người hay đội trong câu.`;

  return listed && fault;
}

function unquotedClaim({ text, anchors, proof }: Check): string {
  const about = (quote: string) => anonymous(anchors) || mentioned({ anchors, corpus: corpusOf({ text: quote }) });
  const proves = ({ proof: wanted, anyone }: GuardedClaim) => proof.quotes.some((quote) => wanted.test(quote) && (anyone || about(quote)));
  const unproven = (claim: GuardedClaim) => claim.said.test(text) && !proves(claim);
  const labels = GUARDED_CLAIMS.filter(unproven).map((claim) => claim.label);
  const listed = labels.join(", ");
  const fault = `Câu trích không nói "${listed}" về đúng người hay đội này.`;

  return listed && fault;
}

function factNote(check: Check): string {
  const missing = missingFacts(check);
  const minute = misplacedMinute(check);
  const claim = unquotedClaim(check);
  const figures = unquotedNumbers(check);
  const done = unfinishedClaim(check);
  const faults = [missing, figures, minute, claim, done].filter(Boolean);
  const note = faults.join(" ");

  return note;
}

function leadNote({ text, anchors }: { text: string; anchors: Anchors }): string {
  const bareQuestion = QUESTION.test(text) && anchors.numbers.length === 0;
  if (bareQuestion) {
    return "";
  }

  const asserted = !anonymous(anchors) && ASSERTIVE.test(text);
  const dated = anchors.numbers.length > 0 || EVENT_TIME.test(text);

  if (asserted || dated) {
    return "Câu này nêu dữ kiện, không được tính là lời dẫn: phải dẫn chứng hoặc sửa.";
  }

  return "";
}

function claimsSomething({ text, anchors }: { text: string; anchors: Anchors }): boolean {
  const dated = anchors.numbers.length > 0 || EVENT_TIME.test(text);
  const attributed = !anonymous(anchors) && CLAIMED.test(text);
  const guarded = GUARDED_CLAIMS.some(({ said }) => said.test(text));

  return [dated, attributed, guarded].some(Boolean);
}

function inventedNote({ anchors, everything, preamble }: { anchors: Anchors; everything: string; preamble: string }): string {
  const corpus = corpusOf({ text: everything, preamble });
  const names = anchors.names.filter((name) => !hasName({ name, corpus }));
  const teams = anchors.teams.filter((team) => !corpus.teams.has(team));
  const listed = [...names, ...teams].join(", ");
  const fault = `Câu đùa đưa vào tên không có trong hồ sơ: ${listed}.`;

  return listed && fault;
}

function quotedNote({ anchored, verdict, sources, preamble, reasked }: Quoted): string {
  const proof = proofOf({ verdict, sources });
  if (!proof) {
    return "Câu trích không có thật trong bài đã nêu, hoặc quá ngắn.";
  }

  return factNote({ ...anchored, proof, preamble, reasked });
}

function evidenceNote({ text, verdict, sources, preamble, reasked }: Answered): string {
  const everything = sources.map((source) => source.text).join("\n");
  const { kind } = verdict;
  const known = kind === SentenceKind.FACT ? knownNames(everything) : mentionedNames(everything);
  const anchors = anchorsOf({ text, known });
  const impersonal = personNames({ names: anchors.names, preamble }).length === 0;
  if (kind === SentenceKind.LEAD && impersonal) {
    return leadNote({ text, anchors });
  }

  const harmless = personNames({ names: anchors.names, preamble }).length === 0;
  const banter = kind === SentenceKind.JOKE && harmless && !claimsSomething({ text, anchors });
  if (banter) {
    return inventedNote({ anchors, everything, preamble });
  }

  return quotedNote({ anchored: { text, anchors }, verdict, sources, preamble, reasked });
}

function sourceLines({ id, text }: EvidenceSource) {
  const spans = sentenceSpans(text);
  const toLine = (span: (typeof spans)[number]) => ({ id, span: span.text });

  return spans.map(toLine);
}

function namedLiterally({ anchors, line }: { anchors: Anchors; line: string }): boolean {
  const words = new Set(spelledParts(line));
  const named = anchors.names.some((name) => spelledParts(name).every((part) => words.has(part)));
  const corpus = corpusOf({ text: line });
  const teamed = anchors.teams.some((team) => corpus.teams.has(team));

  return named || teamed;
}

function contestedMinute({ text, sources }: Pick<SentenceCase, "text" | "sources">): boolean {
  const everything = sources.map((source) => source.text).join("\n");
  const known = knownNames(everything);
  const anchors = anchorsOf({ text, known });
  if (anonymous(anchors)) {
    return false;
  }

  const minutes = [...text.matchAll(MINUTE)].map((match) => Number(match[1]));
  const lines = sources.flatMap(sourceLines);
  const disputed = (minute: number) => {
    const holding = lines.filter((line) => corpusOf({ text: line.span }).numbers.includes(minute));
    const agreeing = holding.filter((line) => namedLiterally({ anchors, line: line.span }));
    const agreeingIds = agreeing.map((line) => line.id);
    const backers = new Set(agreeingIds);
    const elsewhere = (line: (typeof holding)[number]) => !backers.has(line.id) && knownNames(line.span).size > 0;
    const dissentingIds = holding.filter(elsewhere).map((line) => line.id);
    const dissenting = new Set(dissentingIds);
    const outvoted = backers.size >= MIN_BACKING_REPORTS && dissenting.size === 1;

    return backers.size > 0 && dissenting.size > 0 && !outvoted;
  };

  return minutes.some(disputed);
}

function withoutMinute(text: string): string {
  const bare = text.replace(MINUTE_PHRASE, "").replace(/\s+([,.;:!?])/g, "$1").trim();
  const first = bare.charAt(0).toUpperCase();

  const rest = bare.slice(1);
  const sentence = `${first}${rest}`;

  return sentence;
}

function bannedNote({ verdict, solemn, text }: SentenceCase & { verdict: SentenceVerdict }): string {
  const { kind } = verdict;
  const joking = kind === SentenceKind.JOKE;
  const unfit = joking && (solemn || SENSITIVE.test(text));
  const filler = kind === SentenceKind.LEAD && solemn && !TRANSITION.test(text);
  if (unfit || filler) {
    return "Tin toà án, tin nặng hay chuyện chấn thương, cái chết không nhận câu đùa và câu thêm thắt.";
  }

  return "";
}

function overruled(sentenceCase: SentenceCase & { verdict: SentenceVerdict }): Judgement {
  const { text } = sentenceCase;
  const banned = bannedNote(sentenceCase);
  if (banned) {
    return { state: SentenceState.PATCH, fix: "", note: banned };
  }

  if (contestedMinute(sentenceCase)) {
    const stripped = withoutMinute(text);

    return { state: SentenceState.PATCH, fix: stripped, note: "Các báo gắn mốc phút này cho những việc khác nhau nên bỏ mốc phút." };
  }

  const fault = evidenceNote(sentenceCase);

  return judgedBy(fault);
}

/** Đối chiếu một câu: chưa có trả lời, khai thiếu nguồn, hay dẫn chứng không đứng vững đều không được đi tiếp. */
export function judgeSentence(sentenceCase: SentenceCase): Judgement {
  const { verdict } = sentenceCase;
  if (!verdict) {
    return doubt("Câu này chưa được soát.");
  }

  const { supported, nonsense, fix, note } = verdict;
  if (nonsense || !supported) {
    return { state: SentenceState.PATCH, fix, note };
  }

  const judgement = overruled({ ...sentenceCase, verdict });
  const expendable = verdict.kind !== SentenceKind.FACT && sentenceCase.reasked === true;
  const exhausted = expendable && judgement.state === SentenceState.DOUBT;
  if (exhausted) {
    return { state: SentenceState.PATCH, fix: "", note: judgement.note };
  }

  return judgement;
}
