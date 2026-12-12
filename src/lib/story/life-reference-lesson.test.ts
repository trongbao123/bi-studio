import { expect, it } from "vitest";
import { buildLifeReferenceLesson, referenceFrequencies } from "./life-reference-lesson";
import { lifeReferenceAnalysisSchema, type LifeReferenceAnalysis } from "./life-reference";

const structure: LifeReferenceAnalysis = {
  hookType: "Mở giữa xung đột", mainConflictMinute: 2, escalationMinutes: [4, 9], dialoguePercent: 30,
  climaxMechanism: "phản kháng trực diện", endingStyle: "Kết mở", themeGroup: "Gia đình", narrativeVoice: "Ngôi thứ nhất",
};

it("includes exactly 30% in the lesson and all observed labels in the frequency table", () => {
  const hooks = lifeReferenceAnalysisSchema.shape.hookType.options;
  const samples = [hooks[0], hooks[0], hooks[0], hooks[1], hooks[1], hooks[1], hooks[1], hooks[1], hooks[2], hooks[2]]
    .map((hookType, index) => ({ ...structure, hookType, mainConflictMinute: [0, 4, 6, 14][index] ?? null,
      dialoguePercent: index < 9 ? 30 : 100, escalationMinutes: index < 9 ? [4, 9] : [] }));
  const lesson = buildLifeReferenceLesson(samples);
  expect(lesson).toContain("n=10");
  expect(lesson).toContain("Mở giữa xung đột 3/10");
  expect(lesson).toContain("Câu nói gây sốc 5/10");
  expect(lesson).not.toContain(hooks[2]);
  expect(referenceFrequencies(samples)).toContainEqual({ category: "Móc 30 giây", label: hooks[2], count: 2 });
  expect(lesson).toContain("phút 5 (n=4)");
  expect(lesson).toContain("leo thang: 2");
  expect(lesson).toContain("ước lượng: 30%");
  expect(lesson.length).toBeLessThanOrEqual(1500);
  expect(buildLifeReferenceLesson(samples.slice(1))).toBe("");
  expect(lifeReferenceAnalysisSchema.safeParse({ ...structure, hookType: "tự do" }).success).toBe(false);
});
