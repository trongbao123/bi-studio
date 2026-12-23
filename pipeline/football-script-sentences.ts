import { QuotaExhaustedError } from "@/lib/ai/gemini";
import {
  MIN_SALVAGED_SENTENCES, REVIEW_BATCH_SENTENCES, REVIEW_CONCURRENCY, REVIEW_JOB, REVIEW_MAX_CALLS, REVIEW_MAX_OUTPUT_TOKENS,
} from "@/lib/football/constants/script.constant";
import type { FootballPick } from "@/lib/football/editorial";
import { FootballAiStep } from "@/lib/football/enums/FootballAiStep.enum";
import { ScriptSegmentKind } from "@/lib/football/enums/ScriptSegmentKind.enum";
import { SensitivityLevel } from "@/lib/football/enums/SensitivityLevel.enum";
import { SentenceState } from "@/lib/football/enums/SentenceState.enum";
import { footballAuditSchema, judgeSentence, type Judgement, type SentenceVerdict } from "@/lib/football/evidence";
import type { ScriptSegment } from "@/lib/football/script";
import { sentenceSpans } from "@/lib/football/script-patch";
import { auditPreamble, evidenceSources, factDossier, footballReviewPrompt } from "@/lib/football/script-prompts";
import type { Bulletin } from "./football-script-writer";

/** Các khối đang soát và trạng thái từng câu. */
export interface SentenceReview {
  bulletin: Bulletin;
  blocks: ScriptSegment[];
  targets: number[];
  /** Câu đã đạt, không soát lại. */
  proven: Set<string>;
  /** Lý do phải hỏi lại, theo câu. */
  notes: Map<string, string>;
}

/** Một câu chưa đạt kèm kết luận của code. */
export interface SentenceFault extends Judgement {
  at: number;
  sentence: string;
}

interface Question extends Placed {
  review: SentenceReview;
  note: string;
}

interface Placed {
  at: number;
  sentence: string;
}

interface Numbered extends Placed {
  n: number;
}

interface BlockScope {
  blocks: ScriptSegment[];
  at: number;
  picks: FootballPick[];
}

interface Line {
  sentence: string;
  entry: Numbered | undefined;
  notes: Map<string, string>;
}

interface Block {
  review: SentenceReview;
  at: number;
  numbered: Numbered[];
}

interface Ruling {
  review: SentenceReview;
  entry: Numbered;
  verdicts: SentenceVerdict[];
}

const BLOCK_NAMES: Readonly<Record<ScriptSegmentKind, string>> = {
  [ScriptSegmentKind.TITLE]: "tiêu đề",
  [ScriptSegmentKind.HEADLINE]: "tít trên hình",
  [ScriptSegmentKind.OPENING]: "mở đầu",
  [ScriptSegmentKind.STORY]: "lời đọc một tin",
  [ScriptSegmentKind.RESULTS]: "điểm kết quả",
  [ScriptSegmentKind.FIXTURES]: "điểm lịch đấu",
  [ScriptSegmentKind.CLOSING]: "lời kết",
};

function keyOf({ at, sentence }: Placed): string {
  return `${at}\n${sentence}`;
}

function sentencesOf({ blocks, at }: { blocks: ScriptSegment[]; at: number }): string[] {
  const spans = sentenceSpans(blocks[at].text);

  return spans.map((span) => span.text);
}

/** Khối còn câu chưa đạt. */
export function unprovenBlocks({ blocks, proven }: Pick<SentenceReview, "blocks" | "proven">): number[] {
  const isOpen = (at: number) => {
    const sentences = sentencesOf({ blocks, at });

    return sentences.some((sentence) => !proven.has(keyOf({ at, sentence })));
  };
  const positions = [...blocks.keys()];

  return positions.filter(isOpen);
}

/**
 * Phần đầu của khối gồm toàn câu đã đạt, dừng ngay trước câu đầu tiên chưa đạt. Câu đứng trước không phụ thuộc câu bị cắt
 * nên không phải soát lại. Tin toà án hoặc nhạy cảm không được cắt dở: trả rỗng.
 */
export function provenOpening({ review, at }: { review: SentenceReview; at: number }): string {
  const { blocks, bulletin, proven } = review;
  if (isSolemn({ blocks, at, picks: bulletin.picks })) {
    return "";
  }

  const sentences = sentencesOf({ blocks, at });
  const stop = sentences.findIndex((sentence) => !proven.has(keyOf({ at, sentence })));
  const kept = stop < 0 ? sentences : sentences.slice(0, stop);
  const text = kept.length < MIN_SALVAGED_SENTENCES ? "" : kept.join(" ");

  return text;
}

/** In câu chưa đạt kèm lý do để tra được vì sao một tin bị cắt hoặc bị bỏ. */
export function logUnproven(review: SentenceReview): void {
  const { blocks, notes, proven } = review;
  const targets = unprovenBlocks(review);
  for (const { at, sentence } of numberedSentences({ ...review, blocks, proven, targets })) {
    const { kind, storyIds } = blocks[at];
    const note = notes.get(keyOf({ at, sentence })) ?? "chưa được soát";
    console.warn(`  ✂ ${BLOCK_NAMES[kind]} ${storyIds.join("+")}: “${sentence}” — ${note}`);
  }
}

function scopeOf({ blocks, at, picks }: BlockScope): FootballPick[] {
  const ids = new Set(blocks[at].storyIds);
  if (ids.size === 0) {
    return picks;
  }

  return picks.filter((pick) => ids.has(pick.id));
}

function numberedSentences({ blocks, targets, proven }: SentenceReview): Numbered[] {
  const placedIn = (at: number) => sentencesOf({ blocks, at }).map((sentence) => ({ at, sentence }));
  const listed = targets.flatMap(placedIn);
  const pending = listed.filter((entry) => !proven.has(keyOf(entry)));

  return pending.map((entry, index) => ({ ...entry, n: index + 1 }));
}

function sentenceLine({ sentence, entry, notes }: Line): string {
  if (!entry) {
    const context = `(đã đạt, chỉ để hiểu ngữ cảnh) ${sentence}`;

    return context;
  }

  const note = notes.get(keyOf(entry));
  const line = `[#${entry.n}] ${sentence}`;
  if (!note) {
    return line;
  }

  const questioned = `${line}\n    Máy chưa chấp nhận lượt trước: ${note}`;

  return questioned;
}

function ownerOf({ review, at }: Pick<Block, "review" | "at">): string {
  const { blocks, bulletin } = review;
  if (blocks[at].storyIds.length === 0) {
    return "";
  }

  const scoped = scopeOf({ blocks, at, picks: bulletin.picks });
  const stories = scoped.flatMap((pick) => pick.stories);
  const articles = stories.flatMap((story) => story.articles);
  const ids = articles.map((article) => article.id);
  const listed = ids.join(", ");
  const owner = ` (chỉ dẫn bài ${listed})`;

  return owner;
}

function blockText({ review, at, numbered }: Block): string {
  const { blocks, notes } = review;
  const kind = BLOCK_NAMES[blocks[at].kind];
  const owner = ownerOf({ review, at });
  const lineOf = (sentence: string) => {
    const entry = numbered.find((candidate) => candidate.at === at && candidate.sentence === sentence);

    return sentenceLine({ sentence, entry, notes });
  };
  const lines = sentencesOf({ blocks, at }).map(lineOf);
  const rows = [`## ${kind}${owner}`, ...lines];
  const text = rows.join("\n");

  return text;
}

async function askAuditor({ review, numbered }: { review: SentenceReview; numbered: Numbered[] }): Promise<SentenceVerdict[] | null> {
  const { bulletin, blocks, targets } = review;
  const { context, picks, ai, gate } = bulletin;
  const scopeAt = (at: number) => scopeOf({ blocks, at, picks });
  const scopes = targets.flatMap(scopeAt);
  const relevant = new Set(scopes);
  const dossier = factDossier({ context, picks: [...relevant] });
  const texts = targets.map((at) => blockText({ review, at, numbered }));
  const script = texts.join("\n\n");
  const brief = footballReviewPrompt({ script, dossier });

  await gate.enter(FootballAiStep.REVIEW);

  try {
    const { sentences } = await ai.generateJson({
      ...brief,
      ...gate.cancellation,
      schema: footballAuditSchema,
      temperature: 0,
      job: REVIEW_JOB,
      maxOutputTokens: REVIEW_MAX_OUTPUT_TOKENS,
    });

    return sentences;
  } catch (error) {
    gate.signal?.throwIfAborted();
    if (error instanceof QuotaExhaustedError) {
      throw error;
    }

    console.warn("Một lô soát lỗi, hỏi lại ở lượt sau:", error);

    return null;
  }
}

async function answeredBatch(batch: { review: SentenceReview; numbered: Numbered[] }): Promise<SentenceVerdict[] | null> {
  const first = await askAuditor(batch);
  const spent = batch.review.bulletin.gate.calls[FootballAiStep.REVIEW];
  if (first || spent >= REVIEW_MAX_CALLS) {
    return first;
  }

  return askAuditor(batch);
}

function sentencesFrom({ blocks, at, from }: { blocks: ScriptSegment[]; at: number; from: number }): Placed[] {
  const following = sentencesOf({ blocks, at }).slice(from);

  return following.map((sentence) => ({ at, sentence }));
}

/** Một câu đổi thì câu đó và mọi câu đứng sau trong khối phải soát lại: đại từ có thể đã đổi người. */
export function reopenFollowing({ review, patched }: { review: SentenceReview; patched: ScriptSegment[] }): void {
  const { blocks, proven } = review;
  for (const at of blocks.keys()) {
    const before = sentencesOf({ blocks, at });
    const after = sentencesOf({ blocks: patched, at });
    const from = after.findIndex((sentence, index) => sentence !== before[index]);
    if (from < 0) {
      continue;
    }

    for (const entry of sentencesFrom({ blocks: patched, at, from })) {
      proven.delete(keyOf(entry));
    }
  }
}

/** Câu code không tự vá được thì bỏ dấu đã đạt và hỏi lại kèm lý do. */
export function questionSentence({ review, at, sentence, note }: Question): void {
  const key = keyOf({ at, sentence });
  review.proven.delete(key);
  review.notes.set(key, note);
}

function isSolemn({ blocks, at, picks }: BlockScope): boolean {
  const { kind, storyIds } = blocks[at];
  const leading = [ScriptSegmentKind.TITLE, ScriptSegmentKind.OPENING].includes(kind) ? picks.slice(0, 1) : [];
  const owners = storyIds.length > 0 ? scopeOf({ blocks, at, picks }) : leading;

  return owners.some((pick) => pick.court || pick.sensitivity !== SensitivityLevel.NORMAL);
}

function judged({ review, entry, verdicts }: Ruling): SentenceFault {
  const { bulletin, blocks } = review;
  const { context, picks } = bulletin;
  const { at, sentence } = entry;
  const scoped = scopeOf({ blocks, at, picks });
  const sources = evidenceSources({ context, picks: scoped });
  const preamble = auditPreamble({ context, picks: scoped });
  const verdict = verdicts.find((candidate) => candidate.n === entry.n);
  const solemn = isSolemn({ blocks, at, picks });
  const reasked = review.notes.has(keyOf(entry));
  const judgement = judgeSentence({ text: sentence, verdict, sources, preamble, solemn, reasked });

  return { ...judgement, at, sentence };
}

/** Chia các khối cần soát thành lô giữ nguyên khối, mỗi lô một lượt AI. */
export function reviewBatches(review: SentenceReview): number[][] {
  const batches: number[][] = [];
  let size = 0;

  for (const at of review.targets) {
    const own = numberedSentences({ ...review, targets: [at] });
    const last = batches.at(-1);
    const fits = last !== undefined && size + own.length <= REVIEW_BATCH_SENTENCES;
    if (fits) {
      last.push(at);
      size += own.length;
      continue;
    }

    batches.push([at]);
    size = own.length;
  }

  return batches;
}

async function reviewBatch(review: SentenceReview): Promise<SentenceFault[]> {
  const numbered = numberedSentences(review);
  const verdicts = await answeredBatch({ review, numbered });
  if (!verdicts) {
    return [];
  }

  const results = numbered.map((entry) => judged({ review, entry, verdicts }));
  for (const result of results) {
    const key = keyOf(result);
    if (result.state === SentenceState.PROVEN) {
      review.proven.add(key);
      continue;
    }

    review.notes.set(key, result.note);
  }

  return results.filter((result) => result.state !== SentenceState.PROVEN);
}

/** Soát các câu chưa đạt của những khối đã chọn, chạy song song có giới hạn; ghi câu đạt, trả câu chưa đạt. */
export async function reviewSentences(review: SentenceReview): Promise<SentenceFault[]> {
  const batches = reviewBatches(review);
  const faults: SentenceFault[] = [];

  for (let from = 0; from < batches.length; from += REVIEW_CONCURRENCY) {
    const wave = batches.slice(from, from + REVIEW_CONCURRENCY);
    const asking = (targets: number[]) => reviewBatch({ ...review, targets });
    const pending = wave.map(asking);
    const answers = await Promise.all(pending);
    const found = answers.flat();
    faults.push(...found);
  }

  return faults;
}
