import { describe, expect, it } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import { lifeChapterPrompt, lifeOpeningCheck, lifeOutlinePrompt, lifeScriptRules, lifeWriterSystem } from "./life";
import { lifeElderProfileBlock, lifeElderRule, LifeElderTopicGroup } from "./life-elder";
import { LIFE_NARRATOR_DIRECTIVE, LIFE_NARRATOR_GENDER } from "./constants/life-elder.constant";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { LIFE_TITLE_MAX_CHARS, LIFE_TITLE_HOOK_CHARS, lifeTitleRule } from "./life-title";
import { lifeDoctorPrompt } from "./life-doctor";
import { architectContext } from "./life-plot-options";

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
    expect(request.prompt).not.toContain("female");
    expect(request.prompt).toContain(LIFE_NARRATOR_GENDER);
    expect(request.prompt).toContain(LifeElderTopicGroup.InheritanceConflict);
    const architect = architectContext({ title: chapter.title, outline: chapter.outline, number: chapter.number, elderProfile: PROFILE });
    expect(architect).toContain(lifeElderRule());
    expect(architect).toContain("68");
  });

  it("VOICE-NORTH AC-3 Writer, rewrite and Architect prompts fix a male third-person narrator with consistent Southern wording", () => {
    const chapter = { title: "Tiêu đề thử", outline: "Dàn ý thử", number: 1, elderProfile: PROFILE } as Chapter;
    const block = lifeElderProfileBlock(PROFILE);
    expect(block).toContain(LIFE_NARRATOR_DIRECTIVE);
    expect(block).not.toContain("female");
    expect(lifeChapterPrompt(SERIES, chapter).prompt).toContain(LIFE_NARRATOR_DIRECTIVE);
    expect(architectContext({ title: chapter.title, outline: chapter.outline, number: chapter.number, elderProfile: PROFILE })).toContain(LIFE_NARRATOR_DIRECTIVE);
    expect(LIFE_NARRATOR_DIRECTIVE).toMatch(/ngôi thứ ba/iu);
    expect(LIFE_NARRATOR_DIRECTIVE).toMatch(/miền Nam/u);
    expect(LIFE_NARRATOR_DIRECTIVE).toMatch(/má/u);
    expect(LIFE_NARRATOR_DIRECTIVE).toMatch(/ráng/u);
  });

  it("AC-3 title rules include an optional priority frame from the private pack", () => {
    expect(lifeTitleRule(true)).toContain("[life.elder_title_rule]");
    const legacy = promptText(LifePromptKey.TitleRule, { maxChars: String(LIFE_TITLE_MAX_CHARS), hookChars: String(LIFE_TITLE_HOOK_CHARS) });
    expect(lifeTitleRule(false)).toBe(legacy);
    expect(lifeTitleRule()).toBe(legacy);
  });

  it("AC-11 legacy records can keep their existing Writer, Editor and Doctor contract", () => {
    const chapter = { title: "Truyện cũ", outline: "Dàn ý cũ", number: 1, elderProfile: null } as Chapter;
    const rule = lifeElderRule();
    expect(lifeChapterPrompt(SERIES, chapter).system).not.toContain(rule);
    expect(JSON.stringify(lifeOpeningCheck(false))).not.toContain(rule);
    expect(lifeScriptRules(false).join("\n")).not.toContain(rule);
    expect(JSON.stringify(lifeDoctorPrompt({ paras: ["Lời kể cũ."], elderAudience: false }))).not.toContain(rule);
    expect(architectContext({ title: chapter.title, outline: chapter.outline, number: chapter.number })).not.toContain(rule);
  });
});
