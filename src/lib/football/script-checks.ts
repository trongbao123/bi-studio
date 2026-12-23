import { mentionIssues } from "../story/fact-check";
import type { FactIssue } from "../story/history-types";
import { MIN_STORIES } from "./constants/news.constant";
import {
  COPIED_RUN_WORDS, COURT_MAX_WORDS, ENOUGH_TOLD_STORIES, HARD_MAX_RATIO, HARD_MIN_RATIO, HARD_TOLD_RATIO, ROLE_WORDS,
} from "./constants/script.constant";
import type { FootballPick } from "./editorial";
import { articleText } from "./editorial-text";
import { ScriptSegmentKind } from "./enums/ScriptSegmentKind.enum";
import { TransferState } from "./enums/TransferState.enum";
import { scoreIssues, type ScoreLine } from "./score-check";
import { countSpokenWords, scriptWordRange, type ScriptSegment } from "./script";
import { attributed, hedged, mentionsPick, needsHedge } from "./script-mentions";
import { hedgePrefix, sentenceSpans } from "./script-patch";

/** Những thứ để đối chiếu một kịch bản. */
export interface ScriptFacts {
  picks: FootballPick[];
  results: readonly ScoreLine[];
  mentions: readonly string[];
}

/** Lỗi của một bản nháp đáng viết lại; `distance` là số từ nằm ngoài khoảng yêu cầu. */
export interface DraftReport {
  structure: string[];
  hard: string[];
  local: { at: number; note: string }[];
  distance: number;
}

const UNCONFIRMED: readonly TransferState[] = [TransferState.RUMOUR, TransferState.UNCLEAR];
const QUOTED = /["“][^"”]*["”]/g;
const PROPER_NAME = /(?<![.!?…]\s|^)(?<![\p{L}\p{N}])\p{Lu}[\p{L}\p{N}'’-]*/gu;
const ROLES = new RegExp(`(?<!\\p{L})(?:${ROLE_WORDS.join("|")})(?!\\p{L})`, "giu");

function codeIssue({ quote, note, fix = "" }: { quote: string; note: string; fix?: string }): FactIssue {
  return { quote, verdict: "khong-co", note, fix };
}

function unconfirmed(pick: FootballPick): boolean {
  return pick.unconfirmed || UNCONFIRMED.includes(pick.transfer);
}

function storyAttribution({ segment, pick }: { segment: ScriptSegment; pick: FootballPick }): FactIssue[] {
  if (attributed({ text: segment.text, outlets: pick.outlets })) {
    return [];
  }

  const [first] = sentenceSpans(segment.text);
  const [outlet] = pick.outlets;
  const fix = `Theo ${outlet}, đây là thông tin chưa được xác nhận. ${first?.text ?? ""}`;
  const note = `Tin ${pick.id} chưa chính thức: đoạn này phải nói theo lời báo nào.`;

  return first ? [codeIssue({ quote: first.text, note, fix })] : [];
}

function headingHedge({ segment, picks }: { segment: ScriptSegment; picks: FootballPick[] }): FactIssue[] {
  const open = picks.filter(needsHedge);
  const note = "Nhắc một tin chưa xác nhận thì phải có từ dè dặt.";
  const about = ({ text, pick }: { text: string; pick: FootballPick }) => segment.storyIds.includes(pick.id) || mentionsPick({ sentence: text, pick, picks });
  const unhedged = (text: string) => !hedged(text) && open.some((pick) => about({ text, pick }));
  if (segment.kind === ScriptSegmentKind.TITLE || segment.kind === ScriptSegmentKind.HEADLINE) {
    const fix = hedgePrefix(segment.text);

    return unhedged(segment.text) ? [codeIssue({ quote: segment.text, note, fix })] : [];
  }

  const sentences = sentenceSpans(segment.text).map((sentence) => sentence.text);

  const loose = sentences.filter(unhedged);

  return loose.map((quote) => codeIssue({ quote, note }));
}

function attributionIssues({ segment, picks }: { segment: ScriptSegment; picks: FootballPick[] }): FactIssue[] {
  if (segment.kind !== ScriptSegmentKind.STORY) {
    return headingHedge({ segment, picks });
  }

  const pick = picks.find((candidate) => segment.storyIds.includes(candidate.id));

  return pick && unconfirmed(pick) ? storyAttribution({ segment, pick }) : [];
}

/** Lỗi code tự vá được trong một đoạn: tỉ số, cụm từ cấm, tin chưa xác nhận thiếu rào. */
export function blockIssues({ segment, picks, results, mentions }: ScriptFacts & { segment: ScriptSegment }): FactIssue[] {
  if (segment.text === "") {
    return [];
  }

  const scores = scoreIssues({ text: segment.text, results });
  const banned = mentionIssues({ script: segment.text, words: mentions });
  const unhedged = attributionIssues({ segment, picks });

  return [...scores, ...banned, ...unhedged];
}

function wordRuns(text: string): string[] {
  const unquoted = text.normalize("NFC").replace(QUOTED, " ");
  const plain = unquoted.replace(PROPER_NAME, " ").replace(ROLES, " ");
  const words = plain.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const excess = words.length - COPIED_RUN_WORDS + 1;
  const length = Math.max(0, excess);

  return Array.from({ length }, (_item, start) => words.slice(start, start + COPIED_RUN_WORDS).join(" "));
}

/** Câu chép liền nhiều từ của bài báo; bỏ qua chữ viết hoa, chức vụ và phần trích dẫn khi so. */
export function copiedSentences({ segment, picks }: { segment: ScriptSegment; picks: FootballPick[] }): string[] {
  const articles = picks.flatMap((pick) => pick.stories).flatMap((story) => story.articles);
  const sourceRuns = articles.flatMap((article) => wordRuns(articleText(article)));
  const source = new Set(sourceRuns);
  const sentences = sentenceSpans(segment.text).map((sentence) => sentence.text);

  return sentences.filter((sentence) => wordRuns(sentence).some((run) => source.has(run)));
}

/** Lỗi khung khiến kịch bản không dựng được: mã tin lạ hay lặp, quá ít đoạn, mất tiêu đề. */
export function structureIssues({ segments, picks }: { segments: ScriptSegment[]; picks: FootballPick[] }): string[] {
  const spoken = segments.filter((segment) => segment.kind === ScriptSegmentKind.STORY && segment.text !== "");
  const ids = spoken.map((segment) => segment.storyIds[0]);
  const pickedIds = picks.map((pick) => pick.id);
  const known = new Set(pickedIds);
  const unknown = ids.filter((id) => !known.has(id));
  const repeated = ids.filter((id, index) => ids.indexOf(id) !== index);
  const titled = segments.some((segment) => segment.kind === ScriptSegmentKind.TITLE && segment.text !== "");
  const tooFew = spoken.length < MIN_STORIES ? [`Chỉ có ${spoken.length} đoạn tin, cần ít nhất ${MIN_STORIES}.`] : [];
  const untitled = titled ? [] : ["Thiếu tiêu đề."];
  const strangers = unknown.map((id) => `Mã tin ${id} không có trong thứ tự phát.`);
  const doubles = repeated.map((id) => `Mã tin ${id} bị viết hai đoạn.`);

  return [...strangers, ...doubles, ...tooFew, ...untitled];
}

function lengthFault({ segments, picks }: { segments: ScriptSegment[]; picks: FootballPick[] }): string[] {
  const spoken = segments.filter((segment) => segment.kind !== ScriptSegmentKind.TITLE);
  const words = countSpokenWords(spoken);
  const { minWords, maxWords } = scriptWordRange(picks.length);
  const short = words < minWords * HARD_MIN_RATIO;
  const long = words > maxWords * HARD_MAX_RATIO;

  return short || long ? [`Kịch bản ${words} từ, cần ${minWords}-${maxWords} từ.`] : [];
}

/** Ngưỡng cứng: quá ngắn, quá dài, bỏ nhiều tin, mất tin mở đầu. `picks` là các tin đã chọn ban đầu. */
export function thresholdFaults({ segments, picks, lead }: { segments: ScriptSegment[]; picks: FootballPick[]; lead: FootballPick }): string[] {
  const toldIds = segments.filter((segment) => segment.text !== "").flatMap((segment) => segment.storyIds);
  const told = new Set(toldIds);
  const count = picks.filter((pick) => told.has(pick.id)).length;
  const missing = picks.filter((pick) => !told.has(pick.id)).map((pick) => pick.id);
  const required = Math.min(picks.length * HARD_TOLD_RATIO, ENOUGH_TOLD_STORIES);
  const tooFew = count < required ? [`Thiếu đoạn cho mã tin ${missing.join(", ")}.`] : [];
  const first = segments.find((segment) => segment.kind === ScriptSegmentKind.STORY);
  const opensRight = first !== undefined && first.storyIds.includes(lead.id);
  const misplaced = opensRight ? [] : [`Phải mở bằng tin ${lead.id}.`];

  return [...lengthFault({ segments, picks }), ...tooFew, ...misplaced];
}

function segmentFaults({ segment, at, picks }: { segment: ScriptSegment; at: number; picks: FootballPick[] }): DraftReport["local"] {
  const copied = copiedSentences({ segment, picks });
  const notes = copied.map((sentence) => `"${sentence}": trùng ${COPIED_RUN_WORDS} từ liền với báo, đổi cả cấu trúc câu.`);
  const court = picks.some((pick) => pick.court && segment.storyIds.includes(pick.id));
  const long = court && countSpokenWords([segment]) > COURT_MAX_WORDS;
  const overflow = long ? [`Tin toà án phải dưới ${COURT_MAX_WORDS} từ.`] : [];

  return [...notes, ...overflow].map((note) => ({ at, note }));
}

/** Mọi lỗi mà code không tự vá được, để quyết định viết lại cả bài hay một đoạn. */
export function reviewDraft({ segments, picks }: { segments: ScriptSegment[]; picks: FootballPick[] }): DraftReport {
  const structure = structureIssues({ segments, picks });
  const [lead] = picks;
  const hard = thresholdFaults({ segments, picks, lead });
  const local = segments.flatMap((segment, at) => segmentFaults({ segment, at, picks }));
  const spoken = segments.filter((segment) => segment.kind !== ScriptSegmentKind.TITLE);
  const words = countSpokenWords(spoken);
  const { minWords, maxWords } = scriptWordRange(picks.length);
  const distance = Math.max(0, minWords - words, words - maxWords);

  return { structure, hard, local, distance };
}

/** Bản nào ít lỗi nặng hơn, rồi gần độ dài yêu cầu hơn, thì xếp trước (số nhỏ hơn). */
export function faultRank({ structure, hard, local, distance }: DraftReport): number {
  const structureWeight = 1_000_000_000;
  const hardWeight = 10_000_000;
  const localWeight = 100_000;

  return structure.length * structureWeight + hard.length * hardWeight + local.length * localWeight + distance;
}

/** Bản nháp không có gì đáng viết lại. */
export function isCleanDraft({ structure, hard, local }: DraftReport): boolean {
  return structure.length + hard.length + local.length === 0;
}
