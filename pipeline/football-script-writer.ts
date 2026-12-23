import type { RoutedTextProvider } from "@/lib/ai/types";
import { WRITER_MAX_OUTPUT_TOKENS } from "@/lib/football/constants/script.constant";
import type { FootballPick } from "@/lib/football/editorial";
import { FootballAiStep } from "@/lib/football/enums/FootballAiStep.enum";
import { draftSegments, footballSegmentSchema, footballWriterSchema, type ScriptSegment } from "@/lib/football/script";
import { faultRank, isCleanDraft, reviewDraft, type DraftReport } from "@/lib/football/script-checks";
import { segmentPrompt, writerPrompt, type BulletinContext } from "@/lib/football/script-prompts";
import type { AiGate } from "./football-script-gate";

/** Đầu vào chung của khâu viết và khâu soát. */
export interface Bulletin {
  context: BulletinContext;
  picks: FootballPick[];
  mentions: string[];
  ai: RoutedTextProvider;
  gate: AiGate;
}

/** Bản nháp kèm lỗi code không tự vá được. */
export interface BulletinDraft {
  segments: ScriptSegment[];
  report: DraftReport;
}

interface Rewrite {
  bulletin: Bulletin;
  draft: BulletinDraft;
  at: number;
}

function feedbackOf(notes: string[]): string {
  const lines = notes.map((note) => `- ${note}`);

  return ["Bản trước có lỗi, sửa các điểm sau:", ...lines].join("\n");
}

async function writeFull({ bulletin, feedback }: { bulletin: Bulletin; feedback: string }): Promise<BulletinDraft> {
  const { context, picks, ai, gate } = bulletin;
  const brief = writerPrompt({ context, picks, feedback });
  const job = gate.jobOf(FootballAiStep.WRITER);

  await gate.enter(FootballAiStep.WRITER);

  const answer = await ai.generateJson({ ...brief, ...gate.cancellation, schema: footballWriterSchema, job, maxOutputTokens: WRITER_MAX_OUTPUT_TOKENS });
  const segments = draftSegments({ draft: answer, picks });

  return { segments, report: reviewDraft({ segments, picks }) };
}

async function rewriteSegment({ bulletin, draft, at }: Rewrite): Promise<BulletinDraft> {
  const { context, picks, ai, gate } = bulletin;
  const target = draft.segments[at];
  const own = picks.filter((pick) => target.storyIds.includes(pick.id));
  const notes = draft.report.local.map((fault) => fault.note);
  const feedback = feedbackOf(notes);
  const brief = segmentPrompt({ context, picks: own, current: target.text, feedback });
  const job = gate.jobOf(FootballAiStep.WRITER);

  await gate.enter(FootballAiStep.WRITER);

  const answer = await ai.generateJson({ ...brief, ...gate.cancellation, schema: footballSegmentSchema, job, maxOutputTokens: WRITER_MAX_OUTPUT_TOKENS });
  const segments = draft.segments.with(at, { ...target, text: answer.text.trim() });

  return { segments, report: reviewDraft({ segments, picks }) };
}

function onlyFaultySegment({ structure, hard, local }: DraftReport): number | null {
  const positions = local.map((fault) => fault.at);
  const places = new Set(positions);
  const [at] = places;
  const elsewhere = structure.length + hard.length;

  return elsewhere === 0 && places.size === 1 ? at : null;
}

function rewrite({ bulletin, draft }: { bulletin: Bulletin; draft: BulletinDraft }): Promise<BulletinDraft> {
  const at = onlyFaultySegment(draft.report);
  if (at !== null) {
    return rewriteSegment({ bulletin, draft, at });
  }

  const { structure, hard, local } = draft.report;
  const localNotes = local.map((fault) => fault.note);
  const feedback = feedbackOf([...structure, ...hard, ...localNotes]);

  return writeFull({ bulletin, feedback });
}

/** Viết, và viết lại đúng một lần nếu có lỗi code không tự vá được; giữ bản ít lỗi hơn. */
export async function writeBulletin(bulletin: Bulletin): Promise<BulletinDraft> {
  const first = await writeFull({ bulletin, feedback: "" });
  if (isCleanDraft(first.report)) {
    return first;
  }

  const second = await rewrite({ bulletin, draft: first });

  return faultRank(second.report) <= faultRank(first.report) ? second : first;
}
