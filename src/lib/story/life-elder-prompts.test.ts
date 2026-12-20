import { describe, expect, it } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import { lifeChapterPrompt, lifeOpeningCheck, lifeOutlinePrompt, lifeScriptRules, lifeWriterSystem } from "./life";
import { lifeElderIssueCodes, lifeElderProfileBlock, lifeElderRule, LifeElderTopicGroup } from "./life-elder";
import { LifeElderIssue } from "./enums/LifeElderIssue.enum";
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
    expect(request.prompt).toContain("female");
    expect(request.prompt).toContain(LifeElderTopicGroup.InheritanceConflict);
    const architect = architectContext({ title: chapter.title, outline: chapter.outline, number: chapter.number, elderProfile: PROFILE });
    expect(architect).toContain(lifeElderRule());
    expect(architect).toContain("68");
  });

  it("VOICE-NORTH AC-3 [YC-5] hồ sơ nhân vật chính giữ nguyên giới/tuổi; chỉ dẫn người dẫn chuyện chỉ đến từ bộ prompt private", () => {
    const chapter = { title: "Tiêu đề thử", outline: "Dàn ý thử", number: 1, elderProfile: PROFILE } as Chapter;
    const expected = promptText(LifePromptKey.ElderProfile, { age: "68", gender: "female", topicGroup: LifeElderTopicGroup.InheritanceConflict });
    expect(lifeElderProfileBlock(PROFILE)).toBe(expected);
    expect(lifeChapterPrompt(SERIES, chapter).prompt).toContain(expected);
    expect(architectContext({ title: chapter.title, outline: chapter.outline, number: chapter.number, elderProfile: PROFILE })).toContain(expected);
  });

  it("VOICE-NORTH AC-3 [YC-5] hồ sơ nữ không làm Doctor/máy kiểm gắn NarratorGender khi thân truyện ngôi ba về bà cụ", () => {
    const body = "Bà Lài, năm nay 68 tuổi, lặng lẽ ngồi bên hiên. Con trai bà đã bán mảnh đất.";
    expect(lifeElderIssueCodes({ profile: PROFILE, content: body })).not.toContain(LifeElderIssue.NarratorGender);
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
