import { mentionIssues } from "../story/fact-check";
import type { FactIssue } from "../story/history-types";
import { MIN_STORIES } from "./constants/news.constant";
import { COPIED_RUN_WORDS, HEDGE_WORDS } from "./constants/script.constant";
import type { FootballPick } from "./editorial";
import { articleText } from "./editorial-text";
import { ScriptSegmentKind } from "./enums/ScriptSegmentKind.enum";
import { TransferState } from "./enums/TransferState.enum";
import { wordPattern } from "./feed-text";
import type { PremierLeagueResult } from "./fixtures";
import { scoreIssues } from "./score-check";
import { countSpokenWords, joinSegments, scriptWordRange, type ScriptSegment } from "./script";

/** Những thứ để đối chiếu một kịch bản. */
export interface ScriptFacts {
  picks: FootballPick[];
  results: readonly PremierLeagueResult[];
  mentions: readonly string[];
}

const UNCONFIRMED: readonly TransferState[] = [TransferState.RUMOUR, TransferState.UNCLEAR];
const HEDGE = wordPattern(HEDGE_WORDS);
const LEADING_ARTICLE = /^the\s+/i;

function codeIssue({ quote, note }: { quote: string; note: string }): FactIssue {
  return { quote, verdict: "khong-co", note, fix: "" };
}

function wordRuns(text: string): string[] {
  const words = text.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const excess = words.length - COPIED_RUN_WORDS + 1;
  const length = Math.max(0, excess);

  return Array.from({ length }, (_item, start) => words.slice(start, start + COPIED_RUN_WORDS).join(" "));
}

function copiedIssues({ text, picks }: { text: string; picks: FootballPick[] }): FactIssue[] {
  const articles = picks.flatMap((pick) => pick.stories).flatMap((story) => story.articles);
  const sourceRuns = articles.flatMap((article) => wordRuns(articleText(article)));
  const source = new Set(sourceRuns);
  const sentences = text.match(/[^.!?…\n]+[.!?…]*/g) ?? [];
  const trimmed = sentences.map((sentence) => sentence.trim());
  const copied = trimmed.filter((sentence) => wordRuns(sentence).some((run) => source.has(run)));
  const note = `Chép liền từ ${COPIED_RUN_WORDS} từ trở lên của bài báo — viết lại bằng lời của mình.`;

  return copied.map((quote) => codeIssue({ quote, note }));
}

function namesOutlet({ text, outlets }: { text: string; outlets: string[] }): boolean {
  const spoken = text.toLowerCase();
  const names = outlets.map((outlet) => outlet.replace(LEADING_ARTICLE, "").toLowerCase());

  return names.some((name) => spoken.includes(name));
}

function attributionIssues({ segment, picks }: { segment: ScriptSegment; picks: FootballPick[] }): FactIssue[] {
  const pick = picks.find((candidate) => segment.storyIds.includes(candidate.id));
  const settled = !pick || !UNCONFIRMED.includes(pick.transfer);
  if (settled || segment.text === "") {
    return [];
  }

  const named = namesOutlet({ text: segment.text, outlets: pick.outlets });
  if (named && HEDGE.test(segment.text)) {
    return [];
  }

  const outlets = pick.outlets.join(", ");
  const note = `Tin ${pick.id} chưa chính thức: đoạn này phải nói là tin đồn và theo lời báo nào (${outlets}).`;

  return [codeIssue({ quote: "", note })];
}

/** Lỗi code tự tìm được: tỉ số, chép câu báo, tin đồn thiếu tên báo, cụm từ cấm. */
export function scriptIssues({ segments, picks, results, mentions }: ScriptFacts & { segments: ScriptSegment[] }): FactIssue[] {
  const text = joinSegments(segments);
  const scores = scoreIssues({ text, results });
  const copied = copiedIssues({ text, picks });
  const unattributed = segments.flatMap((segment) => attributionIssues({ segment, picks }));
  const banned = mentionIssues({ script: text, words: mentions });

  return [...scores, ...copied, ...unattributed, ...banned];
}

function structureNotes({ segments, picks }: { segments: ScriptSegment[]; picks: FootballPick[] }): string[] {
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

/** Lỗi khung khiến kịch bản không dựng được: mã tin lạ hay lặp, thiếu tin, mất tiêu đề. */
export function structureIssues(script: { segments: ScriptSegment[]; picks: FootballPick[] }): FactIssue[] {
  const notes = structureNotes(script);

  return notes.map((note) => codeIssue({ quote: "", note }));
}

/** Điểm chưa đạt đáng viết lại nhưng không đủ để bỏ bản tin: độ dài, thiếu tin, mở sai tin. */
export function scriptShortfalls({ segments, picks }: { segments: ScriptSegment[]; picks: FootballPick[] }): string[] {
  const spoken = segments.filter((segment) => segment.kind !== ScriptSegmentKind.TITLE);
  const words = countSpokenWords(spoken);
  const { minWords, maxWords } = scriptWordRange(picks.length);
  const toldIds = segments.flatMap((segment) => segment.storyIds);
  const told = new Set(toldIds);
  const missing = picks.filter((pick) => !told.has(pick.id)).map((pick) => pick.id);
  const lead = segments.find((segment) => segment.kind === ScriptSegmentKind.STORY);
  const [heaviest] = picks;
  const wrongLead = lead !== undefined && !lead.storyIds.includes(heaviest.id);
  const outOfRange = words < minWords || words > maxWords;
  const length = outOfRange ? [`Kịch bản ${words} từ, cần ${minWords}-${maxWords} từ.`] : [];
  const missingList = missing.join(", ");
  const absent = missingList ? [`Thiếu đoạn cho mã tin ${missingList}.`] : [];
  const misplaced = wrongLead ? [`Phải mở bằng tin ${heaviest.id}.`] : [];

  return [...length, ...absent, ...misplaced];
}
