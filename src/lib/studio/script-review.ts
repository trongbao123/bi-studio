import { z } from "zod";
import type { Video } from "@/db/schema";
import { scriptCritiqueSchema } from "@/lib/story/editor";
import { LIFE_ACT_SHARES, lifeDisqualifiers } from "@/lib/story/life-direction";
import { clampAxisScore, LIFE_DOCTOR_BLOCK_SCORE, LIFE_DOCTOR_PASS_SCORE, lifeDoctorRubricFor } from "@/lib/story/life-doctor";

const savedReview = scriptCritiqueSchema.extend({
  scoreHistory: z.array(z.number().int().min(0).max(100)).default([]),
  breakdown: z.record(z.string(), z.number()),
  turnCount: z.number().int().nonnegative().optional(),
  axisReasons: z.record(z.string(), z.string()).optional(),
  issues: z.array(scriptCritiqueSchema.shape.issues.element.extend({
    excerpt: z.string().optional(), act: z.number().int().positive().nullish(),
  })),
  disqualifiers: z.array(z.string()).default([]),
  reasons: z.array(z.string()).default([]),
  bibleConflicts: z.array(z.string()).default([]),
  weakestAct: z.object({ act: z.number() }).nullish().catch(null),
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

/**
 * Hồi yếu nhất Doctor đã lưu, chỉ nhận số nguyên trong 1 đến số hồi của truyện.
 * @param weakestAct - Giá trị `weakestAct` đọc từ output đã lưu.
 * @returns Số hồi hợp lệ, hoặc null khi thiếu hoặc ngoài khoảng.
 */
function validWeakestAct(weakestAct: { act: number } | null | undefined): number | null {
  const act = weakestAct?.act;
  const isValid = act !== undefined && Number.isInteger(act) && act >= 1 && act <= LIFE_ACT_SHARES.length;

  return isValid ? act : null;
}

export function scriptReviewFromJob({ output, ...chapter }: ReviewRow) {
  const parsed = savedReview.safeParse(output);
  if (!parsed.success) return null;
  const verdict = parsed.data;
  const rubric = lifeDoctorRubricFor(verdict.breakdown);
  if (!rubric) return null;
  const axes = rubric.map(({ id, max }) => ({
    turnCount: id === "retention" ? verdict.turnCount : undefined,
    label: axisLabels[id], max, points: clampAxisScore(verdict.breakdown[id], max), reason: verdict.axisReasons?.[id]?.trim(),
  }));
  const disqualifierRules = lifeDisqualifiers();
  const disqualifiers = verdict.disqualifiers.map(id => disqualifierRules.find(rule => rule.id === id)?.label ?? id);

  return {
    ...chapter, axes, score: verdict.score, scoreHistory: verdict.scoreHistory, issues: verdict.issues,
    reasons: verdict.reasons, conflicts: verdict.bibleConflicts,
    disqualifiers, weakestAct: validWeakestAct(verdict.weakestAct),
  };
}

export type ChapterReview = NonNullable<ReturnType<typeof scriptReviewFromJob>>;
export type ReviewFilters = { channel?: string; score?: string; sort?: string };

type AxisScore = { points: number; max: number };

export function reviewScoreTone(value: number | AxisScore) {
  const score = typeof value === "number" ? value : value.points * 100 / value.max;
  if (score >= LIFE_DOCTOR_PASS_SCORE) return "text-emerald-400";
  if (score >= LIFE_DOCTOR_BLOCK_SCORE) return "text-amber-300";
  return "text-red-400";
}
