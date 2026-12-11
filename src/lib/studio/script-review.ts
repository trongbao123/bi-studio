import { z } from "zod";
import type { Video } from "@/db/schema";
import { scriptCritiqueSchema } from "@/lib/story/editor";
import { LIFE_DISQUALIFIERS } from "@/lib/story/life-direction";
import { clampAxisScore, LIFE_DOCTOR_BLOCK_SCORE, LIFE_DOCTOR_PASS_SCORE, lifeDoctorRubricFor } from "@/lib/story/life-doctor";

const savedReview = scriptCritiqueSchema.extend({
  scoreHistory: z.array(z.number().int().min(0).max(100)).default([]),
  breakdown: z.record(z.string(), z.number()),
  axisReasons: z.record(z.string(), z.string()).optional(),
  issues: z.array(scriptCritiqueSchema.shape.issues.element.extend({
    excerpt: z.string().optional(), act: z.number().int().positive().nullish(),
  })),
  disqualifiers: z.array(z.string()).default([]),
  reasons: z.array(z.string()).default([]),
  bibleConflicts: z.array(z.string()).default([]),
});

const axisLabels: Record<string, string> = {
  plot: "Cốt truyện", escalation: "Xung đột và leo thang", causality: "Logic và nhân quả",
  agency: "Tính chủ động của nhân vật", originality: "Tính nguyên bản", retention: "Khả năng giữ chân",
  climax: "Cao trào và giải toả", character: "Nhân vật", emotion: "Cảm xúc", dialogue: "Đối thoại", ending: "Kết truyện",
};

type ReviewRow = {
  jobId: number; chapterId: number; number: number; title: string; channel: string;
  videoId: number | null; status: Video["status"] | null; finishedAt: Date | null; model: string | null; output: unknown;
};

export function scriptReviewFromJob({ output, ...chapter }: ReviewRow) {
  const parsed = savedReview.safeParse(output);
  if (!parsed.success) return null;
  const verdict = parsed.data;
  const rubric = lifeDoctorRubricFor(verdict.breakdown);
  if (!rubric) return null;
  const axes = rubric.map(({ id, max }) => ({
    label: axisLabels[id], max, points: clampAxisScore(verdict.breakdown[id], max), reason: verdict.axisReasons?.[id],
  }));
  return {
    ...chapter, axes, score: verdict.score, scoreHistory: verdict.scoreHistory, issues: verdict.issues,
    reasons: verdict.reasons, conflicts: verdict.bibleConflicts,
    disqualifiers: verdict.disqualifiers.map(id => LIFE_DISQUALIFIERS.find(rule => rule.id === id)?.label ?? id),
  };
}

export type ChapterReview = NonNullable<ReturnType<typeof scriptReviewFromJob>>;
export type ReviewFilters = { channel?: string; score?: string; sort?: string };

export function reviewScoreTone(score: number) {
  if (score >= LIFE_DOCTOR_PASS_SCORE) return "text-emerald-400";
  if (score >= LIFE_DOCTOR_BLOCK_SCORE) return "text-amber-300";
  return "text-red-400";
}

function newestFirst(a: ChapterReview, b: ChapterReview) {
  return (b.finishedAt?.getTime() ?? 0) - (a.finishedAt?.getTime() ?? 0) || b.jobId - a.jobId;
}

/** Chọn lượt hợp lệ mới nhất của từng chương trước khi xét khoảng điểm. */
export function selectReviews(reviews: readonly ChapterReview[], filters: ReviewFilters) {
  const latest = new Map<number, ChapterReview>();
  for (const review of reviews) {
    const previous = latest.get(review.chapterId);
    if (!previous || newestFirst(review, previous) < 0) latest.set(review.chapterId, review);
  }
  return [...latest.values()].filter(review => {
    if (filters.channel && filters.channel !== review.channel) return false;
    if (filters.score === "below") return review.score < LIFE_DOCTOR_PASS_SCORE;
    if (filters.score === "pass") return review.score >= LIFE_DOCTOR_PASS_SCORE;
    return true;
  }).sort((a, b) => (filters.sort === "lowest" && a.score - b.score) || newestFirst(a, b));
}
