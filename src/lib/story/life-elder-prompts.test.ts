import { describe, expect, it } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import { lifeChapterPrompt, lifeOpeningCheck, lifeOutlinePrompt, lifeScriptRules, lifeWriterSystem } from "./life";
import { lifeElderRule, LifeElderTopicGroup } from "./life-elder";
import { lifeTitleRule } from "./life-title";
import { lifeDoctorPrompt } from "./life-doctor";

/** Hồ sơ tổng hợp riêng cho kiểm đường truyền prompt. */
const PROFILE = { age: 68, gender: "female" as const, topicGroup: LifeElderTopicGroup.InheritanceConflict };
/** Series thử không chứa prompt của kênh thật. */
const SERIES = { title: "Kênh thử", genre: "Chuyện đời", bible: "Định hướng thử", style: "", targetWords: 11000 } as Series;

describe("LIFE-ELDER-AUDIENCE prompt plumbing", () => {
  it("AC-1/2 planning, Writer, Editor and Doctor share the private elder contract", () => {
    const rule = lifeElderRule();
    const generated = [
      lifeOutlinePrompt(SERIES, [], 1).system,
      lifeWriterSystem(SERIES),
      JSON.stringify(lifeOpeningCheck()),
      lifeScriptRules().join("\n"),
      JSON.stringify(lifeDoctorPrompt({ paras: ["Lời kể thử."] })),
    ];
    for (const prompt of generated) {
      expect(prompt).toContain(rule);
    }
  });

  it("AC-2 Writer carries stored age, gender and topic rather than inferring them from title", () => {
    const chapter = { title: "Tiêu đề thử", outline: "Dàn ý thử", number: 1, elderProfile: PROFILE } as Chapter;
    const request = lifeChapterPrompt(SERIES, chapter);
    expect(request.prompt).toContain("68");
    expect(request.prompt).toContain("female");
    expect(request.prompt).toContain(LifeElderTopicGroup.InheritanceConflict);
  });

  it("AC-3 title rules include an optional priority frame from the private pack", () => {
    expect(lifeTitleRule()).toContain("[life.elder_title_rule]");
  });
});
