import { expect, it } from "vitest";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptList } from "@/lib/prompts/store";
import { buildLifeReferenceLesson, referenceFrequencies } from "./life-reference-lesson";
import { lifeReferenceAnalysisSchema, type LifeReferenceAnalysis } from "./life-reference";
import { lifeClimaxMechanisms, lifeContentGroups } from "./life-direction";

/** Nhãn danh mục theo thứ tự: móc câu, kiểu kết, ngôi kể, nhóm đề tài (kho prompt giả). */
const categories = promptList(LifePromptKey.ReferenceCategories);

/** Danh mục móc câu (kho prompt giả). */
const hookTypes = promptList(LifePromptKey.ReferenceHookTypes);

/** Danh mục kiểu kết (kho prompt giả). */
const endingStyles = promptList(LifePromptKey.ReferenceEndingStyles);

/** Danh mục ngôi kể (kho prompt giả). */
const voices = promptList(LifePromptKey.ReferenceVoices);

const structure: LifeReferenceAnalysis = {
  hookNote: "Người mẹ bị con trai đuổi ngay trong bữa cơm.", hookType: hookTypes[0], mainConflictMinute: 2, escalationMinutes: [4, 9], dialoguePercent: 30,
  climaxMechanism: lifeClimaxMechanisms()[0].label, endingStyle: endingStyles[0], themeGroup: lifeContentGroups()[0].label, narrativeVoice: voices[0],
};

/** Dòng luật bản học của một nhãn: danh mục, nhãn, số lần, tổng mẫu. */
const ruleLine = (category: string, label: string, count: number, n: number): string => `[life.reference_lesson_rule] ${category} ${label} ${count} ${n}`;

it("includes exactly 30% in the lesson and all observed labels in the frequency table", () => {
  const hooks = lifeReferenceAnalysisSchema().shape.hookType.options;
  const samples = [hooks[0], hooks[0], hooks[0], hooks[1], hooks[1], hooks[1], hooks[1], hooks[1], hooks[2], hooks[2]]
    .map((hookType, index) => ({ ...structure, hookType, mainConflictMinute: [0, 4, 6, 14][index] ?? null,
      dialoguePercent: index < 9 ? 30 : 100, escalationMinutes: index < 9 ? [4, 9] : [] }));
  const lesson = buildLifeReferenceLesson(samples);
  expect(lesson).toContain("[life.reference_lesson_sample] 10");
  expect(lesson).toContain(ruleLine(categories[0], hooks[0], 3, 10));
  expect(lesson).toContain(ruleLine(categories[0], hooks[1], 5, 10));
  expect(lesson).not.toContain(hooks[2]);
  expect(referenceFrequencies(samples)).toContainEqual({ category: categories[0], label: hooks[2], count: 2 });
  expect(lesson).toContain("[life.reference_lesson_conflict] 5 4");
  expect(lesson).toContain("[life.reference_lesson_escalation] 2");
  expect(lesson).toContain("[life.reference_lesson_dialogue] 30");
  expect(lesson.length).toBeLessThanOrEqual(1500);
  expect(buildLifeReferenceLesson(samples.slice(1))).toBe("");
  expect(lifeReferenceAnalysisSchema().safeParse({ ...structure, hookType: "tự do" }).success).toBe(false);
});

it("bỏ danh mục có Khác đứng đầu, kể cả đồng hạng, giữ tần suất gốc", () => {
  for (const unknownCount of [5, 7]) {
    const samples = Array.from({ length: 10 }, (_, i) => i < unknownCount ? { ...structure, hookType: "Khác" as const } : structure);
    expect(buildLifeReferenceLesson(samples)).not.toContain(`[life.reference_lesson_rule] ${categories[0]} `);
    expect(buildLifeReferenceLesson(samples)).toContain(ruleLine(categories[2], voices[0], 10, 10));
    expect(referenceFrequencies(samples)).toContainEqual({ category: categories[0], label: "Khác", count: unknownCount });
  }
});

it("phân tích mới yêu cầu mô tả móc dài 1–120 ký tự", () => {
  for (const hookType of lifeReferenceAnalysisSchema().shape.hookType.options) {
    expect(lifeReferenceAnalysisSchema().safeParse({ ...structure, hookType, hookNote: "a".repeat(120) }).success).toBe(true);
  }
  for (const hookNote of [undefined, "", "a".repeat(121)]) {
    expect(lifeReferenceAnalysisSchema().safeParse({ ...structure, hookNote }).success).toBe(false);
  }
});
