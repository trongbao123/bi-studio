import { expect, it } from "vitest";
import { buildLifeReferenceLesson } from "./life-reference-lesson";

it("tổng hợp móc 30 giây và phân biệt xung đột chưa rõ với xung đột lộ muộn", () => {
  const structure = {
    hookType: "Đối thoại", mainConflictMinute: 2, escalationMinutes: [4, 9], dialoguePercent: 30,
    climaxMechanism: "Lựa chọn", endingStyle: "Mở", themeGroup: "Gia đình", retentionDevice: "Câu hỏi",
  };
  const lesson = buildLifeReferenceLesson([structure, { ...structure, mainConflictMinute: null }]);
  expect(lesson).toContain("Đối thoại (2/2)");
  expect(lesson).toContain("1/1");
  expect(lesson.length).toBeLessThanOrEqual(1500);
  expect(buildLifeReferenceLesson([])).toBe("");
});
