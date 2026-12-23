import { applyFactFixes } from "../story/fact-check";
import type { FactIssue } from "../story/history-types";
import { FALLBACK_CLOSING, NEUTRAL_OPENING, REGION_NAMES } from "./constants/script.constant";
import { stripScores } from "./dossier-scores";
import type { FootballPick } from "./editorial";
import { NewsLang } from "./enums/NewsLang.enum";
import { ScriptSegmentKind } from "./enums/ScriptSegmentKind.enum";
import type { ScriptSegment } from "./script";
import { mentionsPick, needsHedge } from "./script-mentions";

interface Span {
  start: number;
  end: number;
}

interface SentenceSpan extends Span {
  text: string;
}

interface LocatedSpan extends Span {
  score: number;
}

const SENTENCE = /[^.!?…]*(?:[.!?…]+(?!\p{L}|\p{N})["”’)]*|$)/gu;
const ABBREVIATED_END = /(?<![\p{L}\p{N}])(?:TP|TX|TS|ThS|GS|PGS|BS|Mr|St|Dr)\.$/u;
const LABEL_PREFIX = /^Tin(?: [\p{L} ]{1,30})?:\s*/iu;
const MIN_OVERLAP = 0.6;
const EXACT_SCORE = 2;
const HELD_SCORE = 1;

function toSpan(match: RegExpExecArray): SentenceSpan {
  const sentence = match[0].trim();
  const start = match.index + match[0].indexOf(sentence);
  const end = start + sentence.length;

  return { text: sentence, start, end };
}

/** Các câu của một đoạn kèm vị trí trong đoạn. */
export function sentenceSpans(text: string): SentenceSpan[] {
  const matches = [...text.matchAll(SENTENCE)];
  const spoken = matches.filter((match) => match[0].trim() !== "");
  const spans = spoken.map(toSpan);

  return spans.reduce<SentenceSpan[]>((joined, span) => joinAbbreviated({ joined, span, text }), []);
}

function joinAbbreviated({ joined, span, text }: { joined: SentenceSpan[]; span: SentenceSpan; text: string }): SentenceSpan[] {
  const previous = joined.at(-1);
  if (!previous || !ABBREVIATED_END.test(previous.text)) {
    return [...joined, span];
  }

  const merged = { start: previous.start, end: span.end, text: text.slice(previous.start, span.end) };

  return [...joined.slice(0, -1), merged];
}

function wordsOf(text: string): string[] {
  return text.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

function spanHolding({ sentences, wanted }: { sentences: SentenceSpan[]; wanted: string }): LocatedSpan | null {
  for (let length = 1; length <= sentences.length; length += 1) {
    for (let from = 0; from + length <= sentences.length; from += 1) {
      const range = sentences.slice(from, from + length);
      const words = range.flatMap((sentence) => wordsOf(sentence.text));
      const spoken = ` ${words.join(" ")} `;
      if (spoken.includes(wanted)) {
        return { start: range[0].start, end: range[length - 1].end, score: HELD_SCORE };
      }
    }
  }

  return null;
}

function overlapOf({ sentence, words }: { sentence: SentenceSpan; words: string[] }): number {
  const spoken = new Set(wordsOf(sentence.text));
  const shared = words.filter((word) => spoken.has(word)).length;

  return shared / Math.max(words.length, spoken.size);
}

function closestSpan({ sentences, words }: { sentences: SentenceSpan[]; words: string[] }): LocatedSpan | null {
  const scored = sentences.map(({ start, end, text }) => ({ start, end, score: overlapOf({ sentence: { start, end, text }, words }) }));
  const [best] = scored.toSorted((left, right) => right.score - left.score);

  return best && best.score >= MIN_OVERLAP ? best : null;
}

/** Vị trí câu được trích trong đoạn, kể cả khi trích lệch dấu hay sót chữ; `score` càng cao càng chắc. */
export function locateSpan({ text, quote }: { text: string; quote: string }): LocatedSpan | null {
  const words = wordsOf(quote);
  if (words.length === 0) {
    return null;
  }

  const exact = text.indexOf(quote);
  if (exact >= 0) {
    const end = exact + quote.length;

    return { start: exact, end, score: EXACT_SCORE };
  }

  const sentences = sentenceSpans(text);
  const wanted = ` ${words.join(" ")} `;

  return spanHolding({ sentences, wanted }) ?? closestSpan({ sentences, words });
}

function patchOne({ text, issue }: { text: string; issue: FactIssue }): string {
  const span = locateSpan({ text, quote: issue.quote });
  if (!span) {
    return text;
  }

  const quote = text.slice(span.start, span.end);
  const located = { ...issue, quote };

  return applyFactFixes(text, [located]).trim();
}

/** Áp câu sửa của từng lỗi định vị được; câu sửa rỗng là xoá. */
export function patchText({ text, issues }: { text: string; issues: FactIssue[] }): string {
  return issues.reduce((current, issue) => patchOne({ text: current, issue }), text);
}

/** Tít dự phòng khi tít của AI không qua soát: tít báo tiếng Việt đã gỡ tỉ số, không có thì tên mảng. */
export function fallbackHeadline(pick: FootballPick): string {
  const vietnamese = pick.stories.find((story) => story.lang === NewsLang.VI);
  const headline = vietnamese ? stripScores(vietnamese.title) : `Tin ${REGION_NAMES[pick.region]}`;

  return needsHedge(pick) ? hedgePrefix(headline) : headline;
}

/** Rào một tít; tiền tố "Tin …:" đã có thì thay chứ không chồng thêm. */
export function hedgePrefix(headline: string): string {
  const bare = headline.replace(LABEL_PREFIX, "");

  return `Tin chưa xác nhận: ${bare}`;
}

/** Tít không nêu dữ kiện nào, dùng khi cả tít dự phòng cũng không qua soát. */
export function neutralHeadline(pick: FootballPick): string {
  const headline = `Tin ${REGION_NAMES[pick.region]}`;

  return needsHedge(pick) ? hedgePrefix(headline) : headline;
}

/** Mở đầu dựng lại từ tít đã soát của tin đứng đầu mới. */
export function rebuiltOpening(lead: FootballPick | undefined): string {
  if (!lead) {
    return NEUTRAL_OPENING;
  }

  return `Chào các bạn. Mở đầu bản tin hôm nay: ${lead.headline}.`;
}

interface Drop {
  segments: ScriptSegment[];
  pick: FootballPick;
  picks: FootballPick[];
}

function withoutMentions({ segment, pick, picks }: { segment: ScriptSegment; pick: FootballPick; picks: FootballPick[] }): ScriptSegment {
  if (segment.kind === ScriptSegmentKind.STORY) {
    return segment;
  }

  const sentences = sentenceSpans(segment.text).map((sentence) => sentence.text);
  const kept = sentences.filter((sentence) => !mentionsPick({ sentence, pick, picks }));
  const text = kept.join(" ");
  const emptied = segment.kind === ScriptSegmentKind.CLOSING && text === "";
  const remaining = emptied ? FALLBACK_CLOSING : text;

  return { ...segment, text: remaining };
}

/** Bỏ trọn một tin: đoạn đọc, tít, và mọi câu nhắc nó ở tiêu đề, mở đầu, lời kết. */
export function dropPick({ segments, pick, picks }: Drop): ScriptSegment[] {
  const kept = segments.filter((segment) => !segment.storyIds.includes(pick.id));

  const cleaned = kept.map((segment) => withoutMentions({ segment, pick, picks }));

  return cleaned;
}
