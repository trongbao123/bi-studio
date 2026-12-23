import { z } from "zod";
import { ASSERTIVE_WORDS, CLAIMED_WORDS, EVENT_TIME, GUARDED_CLAIMS, MIN_EVIDENCE_WORDS } from "./constants/evidence.constant";
import { normalizeQuote, normalizeQuoteText } from "./editorial-text";
import { SentenceKind } from "./enums/SentenceKind.enum";
import { SentenceState } from "./enums/SentenceState.enum";
import { anchorsOf, corpusOf, hasName, hasNumber, knownNames, type Anchors, type Corpus, type SpokenNumber } from "./evidence-anchors";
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
}

interface Quoted extends Cited {
  anchored: Pick<Check, "text" | "anchors">;
  preamble: string;
}

const ELLIPSIS = /\.{3}|…/u;
const ASSERTIVE = wordPattern(ASSERTIVE_WORDS);
const CLAIMED = wordPattern(CLAIMED_WORDS);
const MINUTE = /phút (?:thứ )?(\d{1,3})/giu;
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
  const numbers = anchors.numbers.filter((number) => !hasNumber({ number, corpus }));
  const figures = numbers.map((number) => String(number.value));
  const missing = [...names, ...teams, ...figures];
  const listed = missing.join(", ");
  const fault = `Bài được dẫn không có: ${listed}.`;

  return listed && fault;
}

function unrelated({ anchors, proof, preamble }: Check): string {
  const introduced = corpusOf({ text: "", preamble });
  const names = anchors.names.filter((name) => !hasName({ name, corpus: introduced }));
  const wanted = { ...anchors, names };
  const total = names.length + wanted.teams.length + wanted.numbers.length;
  const quoted = proof.quotes.join("\n");
  const corpus = corpusOf({ text: quoted });
  const counted = (number: SpokenNumber) => hasNumber({ number, corpus });
  const touched = mentioned({ anchors: wanted, corpus }) || wanted.numbers.some(counted);
  if (total === 0 || touched) {
    return "";
  }

  return "Câu trích không nhắc gì tới người, đội hay con số trong câu.";
}

function misplacedMinute({ text, anchors, proof }: Check): string {
  const spans = proof.quotes.flatMap((quote) => sentenceSpans(quote)).map((span) => span.text);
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
  const proves = (wanted: RegExp) => proof.quotes.some((quote) => wanted.test(quote) && about(quote));
  const unproven = ({ said, proof: wanted }: GuardedClaim) => said.test(text) && !proves(wanted);
  const labels = GUARDED_CLAIMS.filter(unproven).map((claim) => claim.label);
  const listed = labels.join(", ");
  const fault = `Câu trích không nói "${listed}" về đúng người hay đội này.`;

  return listed && fault;
}

function factNote(check: Check): string {
  const missing = missingFacts(check);
  const stray = unrelated(check);
  const minute = misplacedMinute(check);
  const claim = unquotedClaim(check);
  const faults = [missing, stray, minute, claim].filter(Boolean);
  const note = faults.join(" ");

  return note;
}

function leadNote({ text, anchors }: { text: string; anchors: Anchors }): string {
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

function quotedNote({ anchored, verdict, sources, preamble }: Quoted): string {
  const proof = proofOf({ verdict, sources });
  if (!proof) {
    return "Câu trích không có thật trong bài đã nêu, hoặc quá ngắn.";
  }

  return factNote({ ...anchored, proof, preamble });
}

function evidenceNote({ text, verdict, sources, preamble }: Answered): string {
  const everything = sources.map((source) => source.text).join("\n");
  const known = knownNames(everything);
  const anchors = anchorsOf({ text, known });
  const { kind } = verdict;
  if (kind === SentenceKind.LEAD) {
    return leadNote({ text, anchors });
  }

  const banter = kind === SentenceKind.JOKE && !claimsSomething({ text, anchors });
  if (banter) {
    return inventedNote({ anchors, everything, preamble });
  }

  return quotedNote({ anchored: { text, anchors }, verdict, sources, preamble });
}

/** Đối chiếu một câu: chưa có trả lời, khai thiếu nguồn, hay dẫn chứng không đứng vững đều không được đi tiếp. */
export function judgeSentence(sentenceCase: SentenceCase): Judgement {
  const { verdict } = sentenceCase;
  if (!verdict) {
    return doubt("Câu này chưa được soát.");
  }

  const { supported, nonsense, fix, note, kind } = verdict;
  if (nonsense || !supported) {
    return { state: SentenceState.PATCH, fix, note };
  }

  if (kind === SentenceKind.JOKE && sentenceCase.solemn) {
    return { state: SentenceState.PATCH, fix: "", note: "Tin toà án hay tin nặng không được đùa." };
  }

  const fault = evidenceNote({ ...sentenceCase, verdict });

  return judgedBy(fault);
}
