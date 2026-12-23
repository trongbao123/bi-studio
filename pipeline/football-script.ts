import type { RoutedTextProvider } from "@/lib/ai/types";
import { MAX_STORIES, MIN_STORIES } from "@/lib/football/constants/news.constant";
import { EDITION_NAMES, FOOTBALL_SCRIPT_DEADLINE_MS } from "@/lib/football/constants/script.constant";
import type { FootballPick } from "@/lib/football/editorial";
import type { FootballAiStep } from "@/lib/football/enums/FootballAiStep.enum";
import { FootballScriptStatus } from "@/lib/football/enums/FootballScriptStatus.enum";
import { ScriptSegmentKind } from "@/lib/football/enums/ScriptSegmentKind.enum";
import { footballUpcoming, type PremierLeagueFixture, type PremierLeagueResult } from "@/lib/football/fixtures";
import type { ConfirmedMatch } from "@/lib/football/match-scores";
import { countSpokenWords, joinSegments, type ScriptSegment } from "@/lib/football/script";
import { blockIssues, copiedSentences, structureIssues, thresholdFaults } from "@/lib/football/script-checks";
import { assertBulletinPrompts, scoredResults, type BulletinContext } from "@/lib/football/script-prompts";
import type { FootballStory, NewsWindow } from "@/lib/football/stories";
import { FootballPromptKey } from "@/lib/prompts/enums/FootballPromptKey.enum";
import { promptList } from "@/lib/prompts/store";
import type { FactIssue } from "@/lib/story/history-types";
import { auditBulletin, type AuditVerdict } from "./football-script-audit";
import { selectBulletinStories, type EditorialOutcome } from "./football-script-editorial";
import { withWriterFallback } from "./football-script-fallback";
import { createAiGate, type AiGate, type AiPermit } from "./football-script-gate";
import { writeBulletin, type Bulletin, type BulletinDraft } from "./football-script-writer";

/** Tin, tỉ số và lịch của một khung cùng quyền gọi AI. */
export interface FootballScriptRequest extends BulletinContext, AiPermit {
  stories: FootballStory[];
  ai: RoutedTextProvider;
  /** Hạn của cả khâu biên tập, viết và soát; bỏ trống là 25 phút. */
  deadlineMs?: number;
}

/** Kết cục của khung; chỉ `ready` được dựng. `picks` chỉ gồm tin có đoạn đọc, theo thứ tự đọc. */
export interface FootballScriptOutcome extends EditorialOutcome {
  status: FootballScriptStatus;
  title: string;
  segments: ScriptSegment[];
  content: string;
  outline: string;
  words: number;
  issues: FactIssue[];
  warnings: string[];
  calls: Record<FootballAiStep, number>;
}

const MS_PER_MINUTE = 60_000;

function codeIssue(note: string): FactIssue {
  return { quote: "", verdict: "khong-co", note, fix: "" };
}

function spokenSegments(blocks: ScriptSegment[]): ScriptSegment[] {
  const unspoken = [ScriptSegmentKind.TITLE, ScriptSegmentKind.HEADLINE];

  return blocks.filter((block) => !unspoken.includes(block.kind) && block.text !== "");
}

function toldPicks({ segments, picks }: { segments: ScriptSegment[]; picks: FootballPick[] }): FootballPick[] {
  const stories = segments.filter((segment) => segment.kind === ScriptSegmentKind.STORY);
  const told = stories.map((segment) => picks.find((pick) => segment.storyIds.includes(pick.id)));

  return told.filter((pick) => pick !== undefined);
}

function fallbackTitle({ date, edition }: BulletinContext): string {
  const [, month, day] = date.split("-");

  return `${EDITION_NAMES[edition]} ${day}/${month}`;
}

function warningsOf({ segments, picks, told }: { segments: ScriptSegment[]; picks: FootballPick[]; told: FootballPick[] }): string[] {
  const copied = segments.flatMap((segment) => copiedSentences({ segment, picks }));
  const copyNotes = copied.map((sentence) => `Chép gần nguyên câu của báo: "${sentence}"`);
  const toldIds = told.map((pick) => pick.id);
  const kept = new Set(toldIds);
  const unread = picks.filter((pick) => !kept.has(pick.id));
  const missing = unread.map((pick) => `Tin ${pick.id} đã chọn nhưng không được đọc.`);

  return [...copyNotes, ...missing];
}

function remainingIssues({ bulletin, verdict, segments }: { bulletin: Bulletin; verdict: AuditVerdict; segments: ScriptSegment[] }): FactIssue[] {
  const { picks, mentions, context } = bulletin;
  const results = scoredResults(context);
  const coded = verdict.blocks.flatMap((segment) => blockIssues({ segment, picks: verdict.picks, mentions, results }));
  const [lead] = verdict.picks;
  const structure = structureIssues({ segments: verdict.blocks, picks: verdict.picks });
  const hard = lead ? thresholdFaults({ segments, picks, lead }) : [];

  return [...coded, ...[...structure, ...hard].map(codeIssue)];
}

interface Finished {
  bulletin: Bulletin;
  editorial: EditorialOutcome;
  verdict: AuditVerdict;
}

function outcomeOf({ bulletin, editorial, verdict }: Finished): FootballScriptOutcome {
  const { picks, gate, context } = bulletin;
  const spoken = spokenSegments(verdict.blocks);
  const heading = verdict.blocks.find((block) => block.kind === ScriptSegmentKind.TITLE);
  const title = heading?.text || fallbackTitle(context);
  const titled = [{ kind: ScriptSegmentKind.TITLE, storyIds: [], text: title }, ...spoken];
  const blocks = verdict.blocks.filter((block) => block.kind !== ScriptSegmentKind.TITLE);
  const issues = remainingIssues({ bulletin, verdict: { ...verdict, blocks: [titled[0], ...blocks] }, segments: titled });
  const status = issues.length > 0 ? FootballScriptStatus.REJECTED : FootballScriptStatus.READY;
  const told = toldPicks({ segments: spoken, picks: verdict.picks });
  const content = joinSegments(spoken);
  const outline = told.map((pick, index) => `${index + 1}. ${pick.headline}`).join("\n");
  const words = countSpokenWords(spoken);
  const warnings = warningsOf({ segments: spoken, picks, told });
  const rejected = [...editorial.rejected, ...verdict.dropped];
  const { skipped } = editorial;

  return { picks: told, rejected, skipped, status, title, segments: spoken, content, outline, words, issues, warnings, calls: gate.calls };
}

function unfinished({ editorial, gate, status }: { editorial: EditorialOutcome; gate: AiGate; status: FootballScriptStatus }): FootballScriptOutcome {
  const empty = { title: "", segments: [], content: "", outline: "", words: 0, issues: [], warnings: [] };

  return { ...editorial, ...empty, status, calls: gate.calls };
}

function rejectedDraft({ bulletin, editorial, draft }: { bulletin: Bulletin; editorial: EditorialOutcome; draft: BulletinDraft }): FootballScriptOutcome {
  const { structure, hard } = draft.report;
  const spoken = spokenSegments(draft.segments);
  const issues = [...structure, ...hard].map(codeIssue);
  const base = unfinished({ editorial, gate: bulletin.gate, status: FootballScriptStatus.REJECTED });
  const content = joinSegments(spoken);
  const words = countSpokenWords(spoken);

  return { ...base, segments: spoken, content, words, issues };
}

/**
 * Biên tập, viết và soát một bản tin trong trần 2 + 2 + 8 lượt AI và hạn giờ của khâu này.
 *
 * @throws Error khi khung là tập hài, khoá prompt thiếu hay sai, bị huỷ, quá hạn, mất quyền hoặc AI lỗi.
 */
export async function produceFootballScript(request: FootballScriptRequest): Promise<FootballScriptOutcome> {
  const { deadlineMs = FOOTBALL_SCRIPT_DEADLINE_MS, signal } = request;
  const deadline = AbortSignal.timeout(deadlineMs);
  const bounded = signal ? AbortSignal.any([signal, deadline]) : deadline;

  try {
    const outcome = await draftedBulletin({ ...request, signal: bounded });

    deadline.throwIfAborted();

    return outcome;
  } catch (error) {
    if (!deadline.aborted) {
      throw error;
    }

    const minutes = deadlineMs / MS_PER_MINUTE;

    throw new Error(`Quá hạn ${minutes} phút cho khâu viết và soát bản tin.`, { cause: error });
  }
}

async function draftedBulletin(request: FootballScriptRequest): Promise<FootballScriptOutcome> {
  const { date, edition, results, upcoming, confirmed, authorize, signal } = request;
  assertBulletinPrompts(edition);
  const ai = withWriterFallback(request);
  const gate = createAiGate({ authorize, signal });
  const stories = request.stories.slice(0, MAX_STORIES);
  const editorial = await selectBulletinStories({ date, edition, stories, ai, gate });
  if (editorial.picks.length < MIN_STORIES) {
    return unfinished({ editorial, gate, status: FootballScriptStatus.NOT_ENOUGH_NEWS });
  }

  const context = { date, edition, results, upcoming, confirmed };
  const mentions = promptList(FootballPromptKey.BannedMentions);
  const bulletin = { context, picks: editorial.picks, mentions, ai, gate };
  const draft = await writeBulletin(bulletin);
  const unfixable = draft.report.structure.length + draft.report.hard.length;
  if (unfixable > 0) {
    return rejectedDraft({ bulletin, editorial, draft });
  }

  const verdict = await auditBulletin({ bulletin, segments: draft.segments });

  return outcomeOf({ bulletin, editorial, verdict });
}

interface CollectedNews {
  stories: FootballStory[];
  fixtures: PremierLeagueFixture[];
  resultIds: number[];
  window: NewsWindow;
  confirmedResults?: ConfirmedMatch[];
}

/** Phần của `collectFootballNews` mà khâu viết cần; kết quả chỉ gồm trận đã đưa vào hồ sơ. */
export function footballScriptInputs({ stories, fixtures, resultIds, window, confirmedResults: confirmed }: CollectedNews) {
  const listed = fixtures.filter((fixture) => resultIds.includes(fixture.id));
  const results = listed.filter((fixture): fixture is PremierLeagueResult => fixture.homeScore !== null && fixture.awayScore !== null);
  const upcoming = footballUpcoming({ fixtures, window });

  return { stories, results, upcoming, confirmed };
}
