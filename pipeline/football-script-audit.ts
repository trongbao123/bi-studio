import { FALLBACK_CLOSING, NEUTRAL_OPENING, REVIEW_MAX_OUTPUT_TOKENS, REVIEW_PATCH_ROUNDS } from "@/lib/football/constants/script.constant";
import type { FootballPick, RejectedPick } from "@/lib/football/editorial";
import { FootballAiStep } from "@/lib/football/enums/FootballAiStep.enum";
import { ScriptSegmentKind } from "@/lib/football/enums/ScriptSegmentKind.enum";
import { headlineSegments, joinSegments, type ScriptSegment } from "@/lib/football/script";
import { blockIssues } from "@/lib/football/script-checks";
import { dropPick, fallbackHeadline, locateSpan, patchText, rebuiltOpening } from "@/lib/football/script-patch";
import { factDossier, footballReviewPrompt } from "@/lib/football/script-prompts";
import { factIssuesSchema } from "@/lib/story/fact-check";
import type { FactIssue } from "@/lib/story/history-types";
import type { Bulletin } from "./football-script-writer";

/** Kịch bản sau vòng soát: mọi khối còn lại đều đã được soát đúng nguyên văn. */
export interface AuditVerdict {
  blocks: ScriptSegment[];
  picks: FootballPick[];
  dropped: RejectedPick[];
  issues: FactIssue[];
}

interface Findings {
  byBlock: Map<number, FactIssue[]>;
  unlocated: FactIssue[];
}

interface Review {
  bulletin: Bulletin;
  blocks: ScriptSegment[];
  targets: number[];
}

interface Assignment extends Omit<Review, "bulletin"> {
  findings: Findings;
  issues: FactIssue[];
}

interface Converged {
  blocks: ScriptSegment[];
  findings: Findings;
}

function picksOf({ blocks, targets, picks }: { blocks: ScriptSegment[]; targets: number[]; picks: FootballPick[] }): FootballPick[] {
  const owned = targets.flatMap((at) => blocks[at].storyIds);
  const ids = new Set(owned);
  const headings = targets.some((at) => blocks[at].storyIds.length === 0);
  const lead = headings ? picks.slice(0, 1) : [];
  const own = picks.filter((pick) => ids.has(pick.id));
  const chosen = new Set([...lead, ...own]);

  return [...chosen];
}

function bestTarget({ blocks, targets, quote }: { blocks: ScriptSegment[]; targets: number[]; quote: string }): number | undefined {
  const scoreOf = (at: number) => locateSpan({ text: blocks[at].text, quote })?.score ?? 0;
  const ranked = targets.map((at) => ({ at, score: scoreOf(at) })).toSorted((left, right) => right.score - left.score);
  const [best] = ranked.filter((entry) => entry.score > 0);

  return best?.at;
}

function assignIssues({ findings, issues, blocks, targets }: Assignment): void {
  for (const issue of issues) {
    const found = bestTarget({ blocks, targets, quote: issue.quote });
    const only = targets.length === 1 ? targets[0] : undefined;
    const at = found ?? only;
    if (at === undefined) {
      findings.unlocated.push(issue);
      continue;
    }

    const known = findings.byBlock.get(at) ?? [];
    findings.byBlock.set(at, [...known, issue]);
  }
}

function codeFindings({ bulletin, blocks }: { bulletin: Bulletin; blocks: ScriptSegment[] }): Findings {
  const { picks, mentions, context } = bulletin;
  const found = blocks.map((segment) => blockIssues({ segment, picks, mentions, results: context.results }));
  const entries = found.map((issues, at) => [at, issues] as const);
  const faulty = entries.filter(([, issues]) => issues.length > 0);
  const byBlock = new Map(faulty);

  return { byBlock, unlocated: [] };
}

async function reviewBlocks({ bulletin, blocks, targets }: Review): Promise<Findings> {
  const { context, picks, ai, gate } = bulletin;
  const chosen = targets.map((at) => blocks[at]);
  const relevant = picksOf({ blocks, targets, picks });
  const dossier = factDossier({ context, picks: relevant });
  const script = joinSegments(chosen);
  const brief = footballReviewPrompt({ script, dossier });

  await gate.enter(FootballAiStep.REVIEW);

  const { issues } = await ai.generateJson({
    ...brief,
    ...gate.cancellation,
    schema: factIssuesSchema,
    temperature: 0,
    job: "fact-check",
    maxOutputTokens: REVIEW_MAX_OUTPUT_TOKENS,
  });
  const findings = codeFindings({ bulletin, blocks });
  assignIssues({ findings, issues, blocks, targets });

  return findings;
}

function patchBlock({ block, issues }: { block: ScriptSegment; issues: FactIssue[] | undefined }): ScriptSegment {
  if (!issues) {
    return block;
  }

  const text = patchText({ text: block.text, issues });

  return { ...block, text };
}

function patchBlocks({ blocks, findings }: Converged): { patched: ScriptSegment[]; dirty: number[] } {
  const patched = blocks.map((block, at) => patchBlock({ block, issues: findings.byBlock.get(at) }));
  const rewritten = (at: number) => patched[at].text !== blocks[at].text && patched[at].text !== "";
  const dirty = [...patched.keys()].filter(rewritten);

  return { patched, dirty };
}

async function confirmBlocks({ bulletin, blocks, targets }: Review): Promise<Findings> {
  if (targets.length === 0) {
    return codeFindings({ bulletin, blocks });
  }

  return reviewBlocks({ bulletin, blocks, targets });
}

async function convergeBlocks({ bulletin, blocks }: { bulletin: Bulletin; blocks: ScriptSegment[] }): Promise<Converged> {
  let current = blocks;
  let targets = current.flatMap((block, at) => (block.text === "" ? [] : [at]));
  const unlocated: FactIssue[] = [];
  const stuck = new Map<number, FactIssue[]>();
  for (let round = 0; round < REVIEW_PATCH_ROUNDS && targets.length > 0; round += 1) {
    const findings = await reviewBlocks({ bulletin, blocks: current, targets });
    unlocated.push(...findings.unlocated);
    const { patched, dirty } = patchBlocks({ blocks: current, findings });
    for (const [at, issues] of findings.byBlock) {
      if (patched[at].text === current[at].text) {
        stuck.set(at, issues);
      }
    }

    current = patched;
    targets = dirty;
  }

  const confirmation = await confirmBlocks({ bulletin, blocks: current, targets });
  const byBlock = new Map([...stuck, ...confirmation.byBlock]);
  const findings = { byBlock, unlocated: [...unlocated, ...confirmation.unlocated] };

  return { blocks: current, findings };
}

function failedPicks({ blocks, findings, picks }: Converged & { picks: FootballPick[] }): FootballPick[] {
  const isBrokenStory = (at: number) => {
    const { kind, text } = blocks[at];
    const broken = findings.byBlock.has(at) || text === "";

    return kind === ScriptSegmentKind.STORY && broken;
  };
  const broken = [...blocks.keys()].filter(isBrokenStory);
  const stories = broken.map((at) => blocks[at]);
  const owned = stories.flatMap((block) => block.storyIds);
  const ids = new Set(owned);

  return picks.filter((pick) => ids.has(pick.id));
}

function repairedBlock({ block, failed }: { block: ScriptSegment; failed: boolean }): ScriptSegment {
  const broken = failed || block.text === "";
  if (!broken) {
    return block;
  }

  const replacements: Partial<Record<ScriptSegmentKind, string>> = {
    [ScriptSegmentKind.OPENING]: NEUTRAL_OPENING,
    [ScriptSegmentKind.CLOSING]: FALLBACK_CLOSING,
  };
  const text = replacements[block.kind] ?? "";

  return { ...block, text };
}

function withHeadline({ pick, blocks }: { pick: FootballPick; blocks: ScriptSegment[] }): FootballPick {
  const heading = blocks.find((block) => block.kind === ScriptSegmentKind.HEADLINE && block.storyIds.includes(pick.id));
  const headline = heading?.text || fallbackHeadline(pick);

  return { ...pick, headline };
}

function removePicks({ blocks, failed, picks }: { blocks: ScriptSegment[]; failed: FootballPick[]; picks: FootballPick[] }): ScriptSegment[] {
  return failed.reduce((rest, pick) => dropPick({ segments: rest, pick, picks }), blocks);
}

async function reopen({ bulletin, blocks, picks }: { bulletin: Bulletin; blocks: ScriptSegment[]; picks: FootballPick[] }): Promise<ScriptSegment[]> {
  const at = blocks.findIndex((block) => block.kind === ScriptSegmentKind.OPENING);
  const [lead] = picks;
  const opening = rebuiltOpening(lead);
  const rebuilt = blocks.with(at, { ...blocks[at], text: opening });
  const findings = await reviewBlocks({ bulletin: { ...bulletin, picks }, blocks: rebuilt, targets: [at] });
  const failed = findings.byBlock.has(at) || findings.unlocated.length > 0;

  return failed ? rebuilt.with(at, { ...rebuilt[at], text: NEUTRAL_OPENING }) : rebuilt;
}

/**
 * Soát cả bài một lượt rồi chỉ soát khối vừa vá; khối tin còn lỗi thì bỏ trọn tin, khối khác còn lỗi thì
 * thay bằng câu không có khẳng định. Không bản vá nào đi tiếp mà chưa được soát.
 */
export async function auditBulletin({ bulletin, segments }: { bulletin: Bulletin; segments: ScriptSegment[] }): Promise<AuditVerdict> {
  const { picks } = bulletin;
  const [title, ...body] = segments;
  const start = [title, ...headlineSegments(picks), ...body];
  const { blocks, findings } = await convergeBlocks({ bulletin, blocks: start });
  const failed = failedPicks({ blocks, findings, picks });
  const mended = blocks.map((block, at) => repairedBlock({ block, failed: findings.byBlock.has(at) }));
  const kept = picks.filter((pick) => !failed.includes(pick));
  const remaining = removePicks({ blocks: mended, failed, picks });
  const headed = kept.map((pick) => withHeadline({ pick, blocks: remaining }));
  const [lead] = picks;
  const reopened = failed.includes(lead) ? await reopen({ bulletin, blocks: remaining, picks: headed }) : remaining;
  const dropped = failed.map((pick) => ({ storyIds: pick.storyIds, reason: "còn lỗi sự thật sau mọi lượt soát, bỏ trọn tin" }));

  return { blocks: reopened, picks: headed, dropped, issues: findings.unlocated };
}
