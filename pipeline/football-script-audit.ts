import { FALLBACK_CLOSING, NEUTRAL_OPENING, REVIEW_MAX_CALLS, REVIEW_PATCH_ROUNDS } from "@/lib/football/constants/script.constant";
import type { FootballPick, RejectedPick } from "@/lib/football/editorial";
import { FootballAiStep } from "@/lib/football/enums/FootballAiStep.enum";
import { ScriptSegmentKind } from "@/lib/football/enums/ScriptSegmentKind.enum";
import { SentenceState } from "@/lib/football/enums/SentenceState.enum";
import { headlineSegments, type ScriptSegment } from "@/lib/football/script";
import { blockIssues } from "@/lib/football/script-checks";
import { dropPick, fallbackHeadline, neutralHeadline, patchText, rebuiltOpening } from "@/lib/football/script-patch";
import { scoredResults } from "@/lib/football/script-prompts";
import type { FactIssue } from "@/lib/story/history-types";
import {
  logUnproven, provenOpening, questionSentence, reopenFollowing, reviewBatches, reviewSentences, unprovenBlocks, type SentenceFault, type SentenceReview,
} from "./football-script-sentences";
import type { Bulletin } from "./football-script-writer";

/** Kịch bản sau vòng soát: mọi câu còn lại đều đã được soát đúng nguyên văn. */
export interface AuditVerdict {
  blocks: ScriptSegment[];
  picks: FootballPick[];
  dropped: RejectedPick[];
}

interface Converged {
  blocks: ScriptSegment[];
  broken: Set<number>;
}

interface Patching {
  review: SentenceReview;
  faults: SentenceFault[];
  closing: boolean;
}

interface BlockPatch {
  block: ScriptSegment;
  issues: FactIssue[];
  picks: FootballPick[];
}

function codeFindings({ bulletin, blocks }: { bulletin: Bulletin; blocks: ScriptSegment[] }): Map<number, FactIssue[]> {
  const { picks, mentions, context } = bulletin;
  const results = scoredResults(context);
  const found = blocks.map((segment) => blockIssues({ segment, picks, mentions, results }));
  const entries = found.map((issues, at) => [at, issues] as const);
  const faulty = entries.filter(([, issues]) => issues.length > 0);

  return new Map(faulty);
}

function auditIssues({ faults, at }: { faults: SentenceFault[]; at: number }): FactIssue[] {
  const own = faults.filter((fault) => fault.at === at && fault.state === SentenceState.PATCH);

  return own.map(({ sentence, fix, note }) => ({ quote: sentence, verdict: "khong-co", note, fix }));
}

function patchBlock({ block, issues, picks }: BlockPatch): ScriptSegment {
  if (issues.length === 0) {
    return block;
  }

  const patched = patchText({ text: block.text, issues });
  const pick = picks.find((candidate) => block.storyIds.includes(candidate.id));
  const emptied = block.kind === ScriptSegmentKind.HEADLINE && patched === "";
  const text = emptied && pick ? fallbackHeadline(pick) : patched;

  return { ...block, text };
}

function patchBlocks({ review, faults, closing }: Patching): ScriptSegment[] {
  const { bulletin, blocks } = review;
  const coded = codeFindings({ bulletin, blocks });
  const patched: ScriptSegment[] = [];
  for (const [at, block] of blocks.entries()) {
    const found = coded.get(at) ?? [];
    const fixable = found.filter((issue) => closing || !needsAnswer(issue));
    const audited = auditIssues({ faults, at });
    const issues = [...audited, ...fixable];
    const mended = patchBlock({ block, issues, picks: bulletin.picks });
    patched.push(mended);
  }

  reopenFollowing({ review, patched });
  if (!closing) {
    questionUnfixable({ review, coded });
  }

  return patched;
}

function needsAnswer({ verdict, fix }: FactIssue): boolean {
  return verdict === "mau-thuan" && fix === "";
}

function questionUnfixable({ review, coded }: { review: SentenceReview; coded: Map<number, FactIssue[]> }): void {
  for (const [at, issues] of coded) {
    for (const { quote, note } of issues.filter(needsAnswer)) {
      questionSentence({ review, at, sentence: quote, note });
    }
  }
}

function brokenBlocks(review: SentenceReview): Set<number> {
  const coded = codeFindings(review);
  const unproven = unprovenBlocks(review);

  return new Set([...coded.keys(), ...unproven]);
}

async function convergeBlocks(review: SentenceReview): Promise<Converged> {
  let current = review;

  for (let round = 0; round <= REVIEW_PATCH_ROUNDS; round += 1) {
    const targets = unprovenBlocks(current);
    const pending = { ...current, targets };
    const planned = current.bulletin.gate.calls[FootballAiStep.REVIEW] + reviewBatches(pending).length;
    if (planned >= REVIEW_MAX_CALLS) {
      break;
    }

    const faults = targets.length > 0 ? await reviewSentences(pending) : [];

    if (round === REVIEW_PATCH_ROUNDS) {
      break;
    }

    const closing = round === REVIEW_PATCH_ROUNDS - 1;
    const blocks = patchBlocks({ review: current, faults, closing });
    current = { ...current, blocks };
  }

  const broken = brokenBlocks(current);

  return { blocks: current.blocks, broken };
}

function failedPicks({ blocks, broken, picks }: Converged & { picks: FootballPick[] }): FootballPick[] {
  const isBrokenStory = (at: number) => {
    const { kind, text } = blocks[at];
    const faulty = broken.has(at) || text === "";

    return kind === ScriptSegmentKind.STORY && faulty;
  };
  const positions = [...blocks.keys()].filter(isBrokenStory);
  const stories = positions.map((at) => blocks[at]);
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
  const headline = heading?.text || neutralHeadline(pick);

  return { ...pick, headline };
}

function removePicks({ blocks, failed, picks }: { blocks: ScriptSegment[]; failed: FootballPick[]; picks: FootballPick[] }): ScriptSegment[] {
  return failed.reduce((rest, pick) => dropPick({ segments: rest, pick, picks }), blocks);
}

async function reopen({ bulletin, blocks }: { bulletin: Bulletin; blocks: ScriptSegment[] }): Promise<ScriptSegment[]> {
  const at = blocks.findIndex((block) => block.kind === ScriptSegmentKind.OPENING);
  const [lead] = bulletin.picks;
  const opening = rebuiltOpening(lead);
  const rebuilt = blocks.with(at, { ...blocks[at], text: opening });
  const review = { bulletin, blocks: rebuilt, targets: [at], proven: new Set<string>(), notes: new Map<string, string>() };
  const faults = await reviewSentences(review);
  const failed = faults.length > 0 || codeFindings(review).has(at);
  if (!failed) {
    return rebuilt;
  }

  const neutral = { ...rebuilt[at], text: NEUTRAL_OPENING };

  return rebuilt.with(at, neutral);
}

function salvageStories({ review, broken }: { review: SentenceReview; broken: Set<number> }): Converged {
  const { blocks, bulletin } = review;
  const trimBlock = (at: number): ScriptSegment => {
    const block = blocks[at];
    const cut = broken.has(at) && block.kind === ScriptSegmentKind.STORY;
    const text = cut ? provenOpening({ review, at }) : block.text;

    return text === "" ? block : { ...block, text };
  };
  const places = [...blocks.keys()];
  const trimmed = places.map(trimBlock);
  const coded = codeFindings({ bulletin, blocks: trimmed });
  const isSaved = (at: number) => trimmed[at].text !== blocks[at].text && !coded.has(at);
  const positions = [...broken];
  const lost = positions.filter((at) => !isSaved(at));
  const remaining = new Set(lost);

  return { blocks: trimmed, broken: remaining };
}

/**
 * Soát từng câu của cả bài một lượt rồi chỉ soát câu chưa đạt; tin còn câu chưa đạt thì cắt từ câu đó trở đi, phần còn lại
 * quá ngắn thì bỏ trọn tin; khối khác thì thay bằng câu không có khẳng định. Không câu nào đi tiếp mà chưa được chứng minh.
 */
export async function auditBulletin({ bulletin, segments }: { bulletin: Bulletin; segments: ScriptSegment[] }): Promise<AuditVerdict> {
  const { picks } = bulletin;
  const [title, ...body] = segments;
  const headings = headlineSegments(picks);
  const start = [title, ...headings, ...body];
  const review = { bulletin, blocks: start, targets: [], proven: new Set<string>(), notes: new Map<string, string>() };
  const converged = await convergeBlocks(review);
  const settled = { ...review, blocks: converged.blocks };
  logUnproven(settled);
  const { blocks, broken } = salvageStories({ review: settled, broken: converged.broken });
  const failed = failedPicks({ blocks, broken, picks });
  const placed = [...blocks.entries()];
  const mended = placed.map(([at, block]) => repairedBlock({ block, failed: broken.has(at) }));
  const kept = picks.filter((pick) => !failed.includes(pick));
  const remaining = removePicks({ blocks: mended, failed, picks });
  const headed = kept.map((pick) => withHeadline({ pick, blocks: remaining }));
  const [lead] = picks;
  const reopened = failed.includes(lead) ? await reopen({ bulletin: { ...bulletin, picks: headed }, blocks: remaining }) : remaining;
  const dropped = failed.map((pick) => ({ storyIds: pick.storyIds, reason: "còn lỗi sự thật sau mọi lượt soát, bỏ trọn tin" }));

  return { blocks: reopened, picks: headed, dropped };
}
