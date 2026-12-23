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

const SENTENCE = /(?:[^.!?…]|[.!?…](?=[\p{L}\p{N}]))*(?:[.!?…]+["”’)]*|$)/gu;
const ABBREVIATED_END = /(?<![\p{L}\p{N}])(?:TP|TX|TS|ThS|GS|PGS|BS|Mr|St|Dr)\.$/u;
const LABEL_PREFIX = /^Tin(?: [\p{L} ]{1,30})?:\s*/iu;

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

/** Mỗi câu một bản vá, chỉ áp khi câu còn nguyên văn; câu sửa rỗng là xoá. */
export function patchText({ text, issues }: { text: string; issues: FactIssue[] }): string {
  const bySentence = new Map<string, FactIssue>();
  for (const issue of issues) {
    const first = bySentence.get(issue.quote) ?? issue;
    bySentence.set(issue.quote, first);
  }

  const patched = applyFactFixes(text, [...bySentence.values()]);

  return patched.trim();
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
