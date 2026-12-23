import type { RoutedTextProvider } from "@/lib/ai/types";
import { MAX_STORIES, MIN_STORIES } from "@/lib/football/constants/news.constant";
import { WRITER_MAX_CALLS,WRITER_MAX_OUTPUT_TOKENS } from "@/lib/football/constants/script.constant";
import type { FootballPick } from "@/lib/football/editorial";
import { FootballAiStep } from "@/lib/football/enums/FootballAiStep.enum";
import { FootballScriptStatus } from "@/lib/football/enums/FootballScriptStatus.enum";
import { ScriptSegmentKind } from "@/lib/football/enums/ScriptSegmentKind.enum";
import { footballUpcoming, type PremierLeagueFixture, type PremierLeagueResult } from "@/lib/football/fixtures";
import { countSpokenWords, draftSegments,footballWriterSchema, joinSegments, patchSegments, type ScriptSegment } from "@/lib/football/script";
import { scriptIssues, scriptShortfalls, structureIssues } from "@/lib/football/script-checks";
import { assertBulletinPrompts, factDossier, factPrompt, writerPrompt, type BulletinContext } from "@/lib/football/script-prompts";
import type { FootballStory, NewsWindow } from "@/lib/football/stories";
import { FootballPromptKey } from "@/lib/prompts/enums/FootballPromptKey.enum";
import { promptList } from "@/lib/prompts/store";
import { auditScriptFacts } from "@/lib/story/fact-check";
import type { FactIssue } from "@/lib/story/history-types";
import { selectBulletinStories, type EditorialOutcome } from "./football-script-editorial";
import { createAiGate, type AiGate, type AiPermit } from "./football-script-gate";

/** Tin, tỉ số và lịch của một khung cùng quyền gọi AI. */
export interface FootballScriptRequest extends BulletinContext, AiPermit {
  stories: FootballStory[];
  ai: RoutedTextProvider;
}

/** Kết cục của khung; chỉ `ready` được dựng. */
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

interface Bulletin {
  request: FootballScriptRequest;
  picks: FootballPick[];
  mentions: string[];
  gate: AiGate;
}

interface Draft {
  segments: ScriptSegment[];
  blocking: FactIssue[];
  shortfalls: string[];
}

interface Verdict {
  segments: ScriptSegment[];
  issues: FactIssue[];
}

function blockingIssues({ segments, bulletin }: { segments: ScriptSegment[]; bulletin: Bulletin }): FactIssue[] {
  const { picks, mentions, request } = bulletin;
  const structure = structureIssues({ segments, picks });
  const content = scriptIssues({ segments, picks, mentions, results: request.results });

  return [...structure, ...content];
}

function writerFeedback({ blocking, shortfalls }: Draft): string {
  const faults = blocking.map(({ quote, note }) => (quote ? `- "${quote}": ${note}` : `- ${note}`));
  const notes = shortfalls.map((shortfall) => `- ${shortfall}`);

  return ["Bản trước có lỗi, viết lại toàn bộ và sửa:", ...faults, ...notes].join("\n");
}

async function writeDraft({ bulletin, feedback }: { bulletin: Bulletin; feedback: string }): Promise<Draft> {
  const { request, picks, gate } = bulletin;
  const brief = writerPrompt({ context: request, picks, feedback });

  const job = gate.jobOf(FootballAiStep.WRITER);

  await gate.enter(FootballAiStep.WRITER);

  const draft = await request.ai.generateJson({
    ...brief,
    ...gate.cancellation,
    schema: footballWriterSchema,
    job,
    maxOutputTokens: WRITER_MAX_OUTPUT_TOKENS,
  });
  const segments = draftSegments({ draft, picks });
  const blocking = blockingIssues({ segments, bulletin });
  const shortfalls = scriptShortfalls({ segments, picks });

  return { segments, blocking, shortfalls };
}

async function writeBulletin(bulletin: Bulletin): Promise<Draft> {
  let best = await writeDraft({ bulletin, feedback: "" });
  for (let call = 1; call < WRITER_MAX_CALLS; call += 1) {
    const clean = best.blocking.length === 0 && best.shortfalls.length === 0;
    if (clean) {
      break;
    }

    const feedback = writerFeedback(best);
    const next = await writeDraft({ bulletin, feedback });
    best = next.blocking.length <= best.blocking.length ? next : best;
  }

  return best;
}

async function auditBulletin({ bulletin, draft }: { bulletin: Bulletin; draft: Draft }): Promise<Verdict> {
  const { request, picks, mentions, gate } = bulletin;
  const broken = structureIssues({ segments: draft.segments, picks });
  if (broken.length > 0) {
    return { segments: draft.segments, issues: broken };
  }

  let { segments } = draft;
  const codeIssues = () => scriptIssues({ segments, picks, mentions: [], results: request.results });
  const patch = ({ issues }: { issues: FactIssue[] }) => {
    segments = patchSegments({ segments, issues });

    return joinSegments(segments);
  };
  const script = joinSegments(segments);
  const dossierText = factDossier({ context: request, picks });
  const audited = await auditScriptFacts({
    ai: request.ai,
    script,
    dossierText,
    prompt: factPrompt,
    mentions,
    recheck: { codeIssues, patch },
    beforeCall: () => gate.enter(FootballAiStep.REVIEW),
    signal: gate.signal,
  });
  const issues = audited.issues.length > 0 ? audited.issues : blockingIssues({ segments, bulletin });

  return { segments, issues };
}

function outcomeOf({ bulletin, editorial, verdict }: { bulletin: Bulletin; editorial: EditorialOutcome; verdict: Verdict }): FootballScriptOutcome {
  const { picks, gate } = bulletin;
  const { segments, issues } = verdict;
  const spoken = segments.filter((segment) => segment.kind !== ScriptSegmentKind.TITLE && segment.text !== "");
  const heading = segments.find((segment) => segment.kind === ScriptSegmentKind.TITLE);
  const title = heading?.text ?? "";
  const status = issues.length > 0 ? FootballScriptStatus.REJECTED : FootballScriptStatus.READY;
  const content = joinSegments(spoken);
  const outline = picks.map((pick, index) => `${index + 1}. ${pick.headline}`).join("\n");
  const words = countSpokenWords(spoken);
  const warnings = scriptShortfalls({ segments, picks });

  return { ...editorial, status, title, segments: spoken, content, outline, words, issues, warnings, calls: gate.calls };
}

function shortOfNews({ editorial, gate }: { editorial: EditorialOutcome; gate: AiGate }): FootballScriptOutcome {
  const status = FootballScriptStatus.NOT_ENOUGH_NEWS;
  const empty = { title: "", segments: [], content: "", outline: "", words: 0, issues: [], warnings: [] };

  return { ...editorial, ...empty, status, calls: gate.calls };
}

/**
 * Biên tập, viết và soát một bản tin trong trần 2 + 2 + 3 lượt AI.
 *
 * @throws Error khi khung là tập hài, thiếu khoá prompt, bị huỷ, mất quyền hoặc AI lỗi.
 */
export async function produceFootballScript(request: FootballScriptRequest): Promise<FootballScriptOutcome> {
  const { date, edition, ai, authorize, signal } = request;
  assertBulletinPrompts(edition);
  const gate = createAiGate({ authorize, signal });
  const stories = request.stories.slice(0, MAX_STORIES);
  const editorial = await selectBulletinStories({ date, edition, stories, ai, gate });
  if (editorial.picks.length < MIN_STORIES) {
    return shortOfNews({ editorial, gate });
  }

  const mentions = promptList(FootballPromptKey.BannedMentions);
  const bulletin = { request, picks: editorial.picks, mentions, gate };
  const draft = await writeBulletin(bulletin);
  const verdict = await auditBulletin({ bulletin, draft });

  return outcomeOf({ bulletin, editorial, verdict });
}

interface CollectedNews {
  stories: FootballStory[];
  fixtures: PremierLeagueFixture[];
  resultIds: number[];
  window: NewsWindow;
}

/** Phần của `collectFootballNews` mà khâu viết cần; kết quả chỉ gồm trận đã đưa vào hồ sơ. */
export function footballScriptInputs({ stories, fixtures, resultIds, window }: CollectedNews) {
  const listed = fixtures.filter((fixture) => resultIds.includes(fixture.id));
  const results = listed.filter((fixture): fixture is PremierLeagueResult => fixture.homeScore !== null && fixture.awayScore !== null);
  const upcoming = footballUpcoming({ fixtures, window });

  return { stories, results, upcoming };
}
