import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DoctorScoreSheet, StoryArchitectOutput } from "./story-architect-output";

const character = (name: string) => ({
  name, role: "nhân vật", want: "được tôn trọng", need: "được điều thử", fear: "bị bỏ rơi", flaw: "sĩ diện",
  past: "nghèo khó", hidden: "một khoản nợ", moralLimit: "không lừa người nghèo", hardChoice: "chọn giữa mẹ và vợ",
});
const bible = {
  characters: [character("Bà Năm"), character("Lan")],
  relationships: [{ a: "Bà Năm", b: "Lan", nature: "mẹ chồng - con dâu" }],
  timeline: [{ when: "20 năm trước", event: "Ông Tư vay nợ" }],
  facts: ["Khoản nợ là có thật"],
  whoKnowsWhat: [{ character: "Bà Năm", knows: "toàn bộ khoản nợ" }],
  secrets: [{ secret: "Khoản nợ của chồng", holder: "Bà Năm", revealAct: 4 }],
  clues: [{ clue: "Tờ giấy ố vàng", plantAct: 2, revealAct: 4 }],
  twists: [
    { twist: "Nợ là của ông Tư", setupAct: 1, revealAct: 4 },
    { twist: "Bà tự nguyện gánh", setupAct: 2, revealAct: 4 },
    { twist: "Người cho vay đã mất", setupAct: 3, revealAct: 5 },
  ],
  acts: [1, 2, 3, 4, 5].map((act) => ({ act, goal: `mục tiêu hồi ${act}`, events: [`sự việc hồi ${act}`] })),
  sourceKey: "k",
};
const directions = [0, 1].map((index) => ({ index, logline: `Hướng truyện số ${index}`, scores: { logic: 8, depth: 7 }, tropeHits: index ? ["adn"] : [] }));

describe("StoryArchitectOutput", () => {
  it("[vòng 2] hồ sơ đã được Outline Doctor sửa thì ghi rõ điểm dàn ý để hướng đã chọn không bị hiểu là hồ sơ gốc", () => {
    const outline = { revised: true, score: 88, scoreHistory: [70, 88], ending: "round-limit" };
    const html = renderToStaticMarkup(createElement(StoryArchitectOutput, { output: { pickedIndex: 0, directions, bible, outline } }));

    expect(html).toContain("đã được Outline Doctor sửa");
    expect(html).toContain("88/100");
  });

  it("đánh dấu hướng được chọn, hiện mô-típ cấm và toàn văn hồ sơ", () => {
    const html = renderToStaticMarkup(createElement(StoryArchitectOutput, { output: { pickedIndex: 0, directions, bible } }));
    expect(html).toContain("✓ được chọn");
    expect(html).toContain("mô-típ cấm: adn");
    expect(html).toContain("Hồ sơ truyện");
    expect(html).toContain("Nợ là của ông Tư");
  });

  it("job cũ không có hồ sơ → chỉ hiện 5 hướng; output sai dạng → không vẽ gì", () => {
    expect(renderToStaticMarkup(createElement(StoryArchitectOutput, { output: { pickedIndex: 0, directions } }))).not.toContain("Hồ sơ truyện");
    expect(renderToStaticMarkup(createElement(StoryArchitectOutput, { output: { foo: 1 } }))).toBe("");
  });
});

describe("DoctorScoreSheet", () => {
  it("vẽ điểm từng trục trên trần + lý do; output Critic cũ (không breakdown) → rỗng", () => {
    const breakdown = { plot: 16, character: 12, causality: 11, retention: 10, emotion: 12, originality: 7, dialogue: 4, ending: 4 };
    const html = renderToStaticMarkup(createElement(DoctorScoreSheet, { output: { breakdown, reasons: ["bí mật lộ sớm ở hồi 2"], bibleConflicts: [] } }));
    expect(html).toContain("<strong>16</strong>/20");
    expect(html).toContain("bí mật lộ sớm ở hồi 2");
    expect(renderToStaticMarkup(createElement(DoctorScoreSheet, { output: { score: 70, issues: [] } }))).toBe("");
    // Model cho vượt trần → Studio hiện điểm đã kẹp, khớp tổng code tính.
    const over = renderToStaticMarkup(createElement(DoctorScoreSheet, { output: { breakdown: { ...breakdown, plot: 25 }, reasons: [], bibleConflicts: [] } }));
    expect(over).toContain("<strong>20</strong>/20");
  });

  it("điểm thang 7 trục mới: vẽ đủ 7 trục kèm tên trục mới", () => {
    const breakdown = { plot: 15, escalation: 16, causality: 12, agency: 11, originality: 6, retention: 8, climax: 7 };
    const html = renderToStaticMarkup(createElement(DoctorScoreSheet, { output: { breakdown, reasons: ["[critical] toàn truyện — kết bằng bài giảng → kết bằng hành động"], bibleConflicts: [] } }));
    expect(html).toContain("escalation <strong>16</strong>/20");
    expect(html).toContain("climax <strong>7</strong>/10");
    expect(html.match(/<li/g)).toHaveLength(8);
    expect(html).toContain("kết bằng bài giảng");
  });

  it("khoá không khớp thang nào → không vẽ, không crash", () => {
    expect(renderToStaticMarkup(createElement(DoctorScoreSheet, { output: { breakdown: { plot: 3 }, reasons: [] } }))).toBe("");
  });
});
