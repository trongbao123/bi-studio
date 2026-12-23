import { z } from "zod";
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

/** Khuôn JSON của lượt viết lại một đoạn. */
export const footballSegmentSchema = z.object({ text: z.string().min(1) });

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

/** Đoạn tin theo đúng thứ tự phát, đoạn điểm kết quả và lịch đứng sau. */
export function orderSegments({ segments, picks }: { segments: ScriptSegment[]; picks: FootballPick[] }): ScriptSegment[] {
  const order = picks.map((pick) => pick.id);
  const rank = ({ storyIds }: ScriptSegment) => {
    const position = order.findIndex((id) => storyIds.includes(id));

    return position < 0 ? order.length : position;
  };

  return segments.toSorted((left, right) => rank(left) - rank(right));
}

/** Bản nháp thành các đoạn: tiêu đề, mở đầu, từng tin theo thứ tự phát, lời kết. */
export function draftSegments({ draft, picks }: { draft: FootballDraft; picks: FootballPick[] }): ScriptSegment[] {
  const { title, opening, segments, closing } = draft;
  const written = segments.map(({ storyId, text }) => bodySegment({ storyId, text: text.trim(), picks }));
  const body = orderSegments({ segments: written, picks });
  const heading = { kind: ScriptSegmentKind.TITLE, storyIds: [], text: title.trim() };
  const lead = { kind: ScriptSegmentKind.OPENING, storyIds: [], text: opening.trim() };
  const farewell = { kind: ScriptSegmentKind.CLOSING, storyIds: [], text: closing.trim() };

  return [heading, lead, ...body, farewell];
}

/** Tít trên hình của các tin, dạng đoạn để soát cùng lời đọc. */
export function headlineSegments(picks: FootballPick[]): ScriptSegment[] {
  return picks.map((pick) => ({ kind: ScriptSegmentKind.HEADLINE, storyIds: pick.storyIds, text: pick.headline }));
}
