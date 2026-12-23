import { z } from "zod";
import { applyFactFixes } from "../story/fact-check";
import type { FactIssue } from "../story/history-types";
import { MAX_WORDS_PER_STORY, MIN_WORDS_PER_STORY, SCRIPT_MAX_WORDS, SCRIPT_MIN_WORDS } from "./constants/script.constant";
import type { FootballPick } from "./editorial";
import { ScriptSegmentKind } from "./enums/ScriptSegmentKind.enum";

/** Khuôn JSON của lượt viết; `storyId` là mã tin, `ket-qua` hoặc `lich-dau`. */
export const footballWriterSchema = z.object({
  title: z.string(),
  opening: z.string(),
  segments: z.array(z.object({ storyId: z.string(), text: z.string() })),
  closing: z.string(),
});

/** Bản nháp của lượt viết. */
export type FootballDraft = z.infer<typeof footballWriterSchema>;

/** Một đoạn lời đọc; bước dựng chia cảnh theo đoạn. */
export interface ScriptSegment {
  kind: ScriptSegmentKind;
  storyIds: string[];
  text: string;
}

/** Khoảng số từ của bản tin theo số tin được phát. */
export interface ScriptWordRange {
  minWords: number;
  maxWords: number;
}

const ROUNDUP_KINDS: readonly ScriptSegmentKind[] = [ScriptSegmentKind.RESULTS, ScriptSegmentKind.FIXTURES];

/** Bản tin đủ tin thì 1.300-1.700 từ, ít tin thì co lại. */
export function scriptWordRange(storyCount: number): ScriptWordRange {
  const minWords = Math.min(SCRIPT_MIN_WORDS, storyCount * MIN_WORDS_PER_STORY);
  const maxWords = Math.min(SCRIPT_MAX_WORDS, storyCount * MAX_WORDS_PER_STORY);

  return { minWords, maxWords };
}

/** Chữ của các đoạn, mỗi đoạn một khối. */
export function joinSegments(segments: ScriptSegment[]): string {
  const blocks = segments.map((segment) => segment.text);

  return blocks.join("\n\n");
}

/** Số từ của các đoạn lời đọc. */
export function countSpokenWords(segments: ScriptSegment[]): number {
  const words = joinSegments(segments).split(/\s+/);

  return words.filter(Boolean).length;
}

function bodySegment({ storyId, text, picks }: { storyId: string; text: string; picks: FootballPick[] }): ScriptSegment {
  const roundup = ROUNDUP_KINDS.find((kind) => kind === storyId);
  if (roundup) {
    return { kind: roundup, storyIds: [], text };
  }

  const pick = picks.find((candidate) => candidate.storyIds.includes(storyId));
  const storyIds = pick ? pick.storyIds : [storyId];

  return { kind: ScriptSegmentKind.STORY, storyIds, text };
}

/** Bản nháp thành các đoạn: tiêu đề, mở đầu, từng tin, lời kết. */
export function draftSegments({ draft, picks }: { draft: FootballDraft; picks: FootballPick[] }): ScriptSegment[] {
  const { title, opening, segments, closing } = draft;
  const body = segments.map(({ storyId, text }) => bodySegment({ storyId, text: text.trim(), picks }));
  const heading = { kind: ScriptSegmentKind.TITLE, storyIds: [], text: title.trim() };
  const lead = { kind: ScriptSegmentKind.OPENING, storyIds: [], text: opening.trim() };
  const farewell = { kind: ScriptSegmentKind.CLOSING, storyIds: [], text: closing.trim() };

  return [heading, lead, ...body, farewell];
}

/** Áp từng câu sửa vào đoạn đầu tiên chứa câu sai, giữ ranh giới đoạn. */
export function patchSegments({ segments, issues }: { segments: ScriptSegment[]; issues: FactIssue[] }): ScriptSegment[] {
  const patched = [...segments];
  for (const issue of issues) {
    const at = patched.findIndex((segment) => issue.quote !== "" && segment.text.includes(issue.quote));
    if (at >= 0) {
      const text = applyFactFixes(patched[at].text, [issue]).trim();
      patched[at] = { ...patched[at], text };
    }
  }

  return patched;
}
