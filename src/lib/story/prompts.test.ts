import { afterEach, describe, expect, it } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { PromptPackError } from "@/lib/prompts/errors";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack, FIXTURE_LIST_SIZE } from "../../../tests/fixtures/prompt-pack";
import { lifeOutlinePrompt } from "./life";
import { LIFE_PROMISE_LINE_LABEL, LIFE_THUMB_LINE_LABEL } from "./life-promise";
import { RECENT_SUMMARY_WINDOW, chapterPrompt, continuePrompt, dropRepeatedParagraphs, firstHourRules, firstPersonStyle, isLongChapter, maxContinues, openerLine, openingRules, outlinePrompt, storyContext, summaryPrompt } from "./prompts";

afterEach(() => {
  installPromptPack(buildFixturePack());
});

const s: Series = {
  id: 1,
  title: "Ma Tôn Trùng Sinh",
  genre: "tiên hiệp",
  premise: "Ma tôn trùng sinh báo thù.",
  bible: "Cảnh giới: Luyện Khí → Trúc Cơ → Kim Đan.",
  style: "ngôi thứ nhất",
  targetWords: 3000,
  autopilot: false,
  autoApprove: false, channel: "main",
  chaptersPerDay: 2,
  episodeChapters: 0,
  voiceStyle: "",
  ttsVoice: "Algenib",
  makeShort: true,
  autoPublish: true,
  createdAt: new Date(0),
};

const ch = (number: number, summary = `tóm tắt ${number}`): Chapter => ({
  id: number,
  seriesId: 1,
  number,
  title: `Chương ${number}`,
  outline: `dàn ý ${number}`,
  content: "",
  summary,
  status: "draft",
  dossier: null,
  factIssues: null,
  openingStyle: null, openingGate: null,
  storyBible: null,
  elderProfile: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

describe("storyContext", () => {
  it("báo là phần mở đầu khi chưa có chương", () => {
    expect(storyContext(s, [])).toContain(`[${StoryPromptKey.StoryContextEmpty}]`);
  });

  it("chỉ giữ tóm tắt của các chương gần nhất, bỏ chương chưa có tóm tắt", () => {
    const list = Array.from({ length: RECENT_SUMMARY_WINDOW + 5 }, (_, i) => ch(i + 1));
    list.push(ch(99, ""));
    const ctx = storyContext(s, list);
    expect(ctx).not.toContain("tóm tắt 5\n");
    expect(ctx).toContain("tóm tắt 6");
    expect(ctx).toContain(`tóm tắt ${RECENT_SUMMARY_WINDOW + 5}`);
    expect(ctx).not.toContain("Chương 99");
  });
});

describe("outlinePrompt", () => {
  it("đánh số nối tiếp chương cuối", () => {
    expect(outlinePrompt(s, [ch(1), ch(2)], 5).prompt).toContain(`[${StoryPromptKey.XianxiaOutlinePrompt}] `);
    expect(outlinePrompt(s, [ch(1), ch(2)], 5).prompt).toMatch(/ 5 3 7 /);
    expect(outlinePrompt(s, [], 10).prompt).toMatch(/ 10 1 10 /);
  });

  it("chỉ chèn xu hướng khi có", () => {
    expect(outlinePrompt(s, [], 5).prompt).not.toContain(`[${StoryPromptKey.XianxiaOutlineTrends}]`);
    expect(outlinePrompt(s, [], 5, "- Chủ đề đang hot: trùng sinh").prompt).toContain(`[${StoryPromptKey.XianxiaOutlineTrends}] - Chủ đề đang hot: trùng sinh`);
  });
});

describe("chapterPrompt", () => {
  it("đưa dàn ý, độ dài và giọng văn vào prompt", () => {
    const p = chapterPrompt(s, [ch(1)], ch(2));
    expect(p.prompt).toContain(`[${StoryPromptKey.XianxiaChapterPrompt}] `);
    expect(p.prompt).toContain("dàn ý 2");
    expect(p.prompt).toContain(`[${StoryPromptKey.XianxiaLengthShort}] 3000`);
    expect(p.system).toContain(`[${StoryPromptKey.XianxiaChapterSystem}] `);
    expect(p.system).toContain("ngôi thứ nhất");
  });
});

describe("chương dài (tập dài mỗi ngày)", () => {
  const long: Series = { ...s, targetWords: 7000 };
  const words = (n: number) => Array.from({ length: n }, (_, i) => `từ${i}`).join(" ");

  it("chỉ chương ≥ 5000 từ mới viết nhiều lượt, cho phép nhiều lượt tiếp hơn", () => {
    expect(isLongChapter(3500)).toBe(false);
    expect(isLongChapter(7000)).toBe(true);
    expect(maxContinues(3500)).toBe(2);
    expect(maxContinues(7000)).toBe(5);
  });

  it("lượt đầu chương dài chỉ viết phần đầu, không kết chương", () => {
    const p = chapterPrompt(long, [], ch(1), { partial: true }).prompt;
    const partialMarker = `[${StoryPromptKey.XianxiaLengthPartial}]`;

    expect(p).toContain(`[${StoryPromptKey.XianxiaLengthLong}] 7000`);
    expect(p).toContain(partialMarker);
    expect(chapterPrompt(long, [], ch(1)).prompt).not.toContain(partialMarker);
    expect(chapterPrompt(s, [], ch(1), { partial: true }).prompt).not.toContain(partialMarker);
  });

  it("viết tiếp: còn nhiều thì dừng giữa mạch, còn ít mới kết cliffhanger", () => {
    const base = chapterPrompt(long, [], ch(1));
    const stopMidway = `[${StoryPromptKey.XianxiaContinueMore}]`;
    const finishChapter = `[${StoryPromptKey.XianxiaContinueFinish}]`;

    expect(continuePrompt(base, words(3000), 7000).prompt).toContain(stopMidway);
    expect(continuePrompt(base, words(6000), 7000).prompt).toContain(finishChapter);
    expect(continuePrompt(chapterPrompt(s, [], ch(1)), words(1000), 3000).prompt).toContain(finishChapter);
  });

  it("bỏ đoạn AI chép lại nguyên văn, giữ thoại ngắn trùng", () => {
    const para = "Hắn đứng giữa đại điện, ánh mắt lạnh như băng, sát khí cuộn trào khiến toàn bộ đám đông nín thở.";
    const written = `Mở đầu.\n\n${para}\n\n"Được."`;
    const part = `${para}\n\n"Được."\n\nĐoạn mới hoàn toàn.`;
    expect(dropRepeatedParagraphs(written, part)).toBe('"Được."\n\nĐoạn mới hoàn toàn.');
  });
});

describe("biblePrompt", () => {
  it("lồng khung cấu trúc 3 bộ hit kèm luật không chép", async () => {
    const { biblePrompt, hitFormula } = await import("./prompts");
    const HIT_FORMULA = hitFormula();
    const p = biblePrompt("phế vật thức tỉnh", "tiên hiệp").prompt;
    expect(p).toContain(`[${StoryPromptKey.XianxiaBiblePrompt}] tiên hiệp phế vật thức tỉnh`);
    expect(p).toContain(HIT_FORMULA);
    expect(HIT_FORMULA).toBe(`[${StoryPromptKey.XianxiaHitFormula}]`);
  });
});

describe("openerLine", () => {
  it("liệt kê đúng chương mở tập trong khoảng dàn ý (tập 3 chương)", () => {
    expect(openerLine({ episodeChapters: 3 }, 16, 7)).toBe(`[${StoryPromptKey.XianxiaOpenerLine}] 16, 19, 22`);
  });
  it("không chế độ tập thì rỗng", () => {
    expect(openerLine({ episodeChapters: 0 }, 16, 7)).toBe("");
  });
});

describe("luật mở đầu kiểu truyện hệ thống", () => {
  it("system chương dựng từ khoá writer_system với đủ luật mở đầu đọc từ kho", () => {
    const p = chapterPrompt(s, [ch(1)], ch(2));
    const rules = openingRules();
    expect(rules).toHaveLength(FIXTURE_LIST_SIZE);
    expect(p.system).toContain(`[${StoryPromptKey.XianxiaWriterSystem}]`);
    for (const rule of rules) expect(p.system).toContain(rule);
  });
  it("chương mở tập dựng từ khoá opener_line", () => {
    expect(openerLine({ episodeChapters: 3 }, 1, 3)).toContain(`[${StoryPromptKey.XianxiaOpenerLine}]`);
  });
});

describe("tập 1 — 1 giờ đầu phải cuốn (khuôn hook Tiểu Hồ Review)", () => {
  it("chương 1–3 nhận đủ luật tập 1, chương 4 thì không", async () => {
    const block = `[${StoryPromptKey.XianxiaFirstHourBlock}]`;
    const p1 = chapterPrompt(s, [], ch(1)).prompt;
    expect(p1).toContain(block);
    for (const r of firstHourRules()) expect(p1).toContain(r);
    expect(chapterPrompt(s, [], ch(3)).prompt).toContain(block);
    expect(chapterPrompt(s, [], ch(4)).prompt).not.toContain(block);
  });
  it("dàn ý chỉ liệt kê chương thuộc tập 1", () => {
    const block = `[${StoryPromptKey.XianxiaFirstHourBlock}]`;
    expect(outlinePrompt(s, [], 10).prompt).toContain(`${block} 1, 2, 3 `);
    expect(outlinePrompt(s, [ch(1), ch(2)], 10).prompt).toContain(`${block} 3 `);
    expect(outlinePrompt(s, [ch(1), ch(2), ch(3)], 10).prompt).not.toContain(block);
  });
  it("giọng ngôi thứ nhất đọc từ kho và đi vào system prompt khi bộ dùng nó", () => {
    expect(firstPersonStyle()).toBe(`[${StoryPromptKey.XianxiaFirstPersonStyle}]`);
    expect(chapterPrompt({ ...s, style: firstPersonStyle() }, [], ch(5)).system).toContain(`[${StoryPromptKey.XianxiaFirstPersonStyle}]`);
  });
});

describe("thiếu biến — AC-3 PROMPTS-PRIVATE", () => {
  it("tóm tắt chương dựng từ hai khoá riêng, biến đi vào prompt", () => {
    const p = summaryPrompt({ number: 4, title: "Tên" }, "nội dung");
    expect(p.system).toBe(`[${StoryPromptKey.StorySummarySystem}]`);
    expect(p.prompt).toBe(`[${StoryPromptKey.StorySummaryPrompt}] 4 Tên nội dung`);
  });
  it("template thiếu biến builder truyền thì không cài được, {{biến}} không bao giờ tới AI", () => {
    const pack = { ...buildFixturePack(), [StoryPromptKey.XianxiaOpenerLine]: { t: "không có biến nào" } };
    expect(() => installPromptPack(pack)).toThrow(PromptPackError);
  });
});

describe("lifeOutlinePrompt — lời hứa khoá (LIFE-OPENING-PROMISE AC-1)", () => {
  it("bắt dàn ý ghi dòng Lời hứa và Chữ thumbnail, chữ chỉ dùng vai vế của tiêu đề", () => {
    const { prompt } = lifeOutlinePrompt({ ...s, genre: "Chuyện đời" }, [], 2);
    expect(prompt).toContain(LIFE_PROMISE_LINE_LABEL);
    expect(prompt).toContain(LIFE_THUMB_LINE_LABEL);
    expect(prompt).toContain("[life.thumb_line_hint]");
  });
});
