import { describe, expect, it, vi } from "vitest";
import type { Ai } from "./editor";
import { LIFE_ENDINGS, lifeEnding, lifeChapterPrompt } from "./life";
import { lastSentences, lifeAvoidFromStories, lifeClosingIssues, LIFE_CLOSING_TAIL_CHARS, sharedClosingNgrams } from "./life-anti-template";
import { critiqueLifeScript, lifeDoctorLintIssues } from "./life-doctor";
import { lifeDoctorSettings } from "./script-critic";
import type { Chapter, Series } from "@/db/schema";

const GENERIC_CLOSING = "Còn các bạn thì sao. Các bạn đã từng ở vị trí của ai trong câu chuyện này, hãy kể cho tôi nghe ở phần bình luận nhé.";

describe("kết truyện: không bắt buộc CTA chung", () => {
  it("không kiểu kết nào còn ép câu hỏi 'đã từng ở vị trí của ai' / mời bình luận", () => {
    for (const ending of LIFE_ENDINGS) {
      expect(ending).not.toContain("vị trí của ai");
      expect(ending).not.toContain("ở phần bình luận");
    }
  });

  it("mọi kiểu kết cho phép kết bằng cảnh nhỏ và ràng buộc CTA (nếu có) vào tình huống riêng của truyện", () => {
    for (let n = 1; n <= LIFE_ENDINGS.length; n++) {
      const ending = lifeEnding(n);
      expect(ending).toContain("không bắt buộc");
      expect(ending).toContain("tình huống riêng");
      expect(ending).toContain("cảnh nhỏ");
    }
  });

  it("prompt viết truyện mang luật kết mới", () => {
    const series = { title: "K", bible: "b", style: "", targetWords: 11000, genre: "Chuyện đời" } as unknown as Series;
    const chapter = { number: 3, title: "T", outline: "- ý" } as unknown as Chapter;
    expect(lifeChapterPrompt(series, chapter).prompt).toContain("không bắt buộc");
  });
});

describe("trùng đoạn kết với truyện gần đây", () => {
  const story = (closing: string) => `Mở đầu riêng. Giữa truyện. ${closing}`;

  it("lastSentences lấy câu cuối", () => {
    expect(lastSentences("Một. Hai. Ba. Bốn.", 2)).toBe("Ba. Bốn.");
  });

  it("đoạn kết chép cụm 5 từ của truyện trước bị bắt", () => {
    expect(sharedClosingNgrams(story(GENERIC_CLOSING), GENERIC_CLOSING).length).toBeGreaterThan(0);
    expect(lifeClosingIssues(story(GENERIC_CLOSING), [GENERIC_CLOSING])).toEqual([expect.stringContaining("Đoạn kết trùng cụm")]);
  });

  it("kết bằng cảnh riêng → không lỗi", () => {
    expect(lifeClosingIssues(story("Bà Năm đặt hai chiếc bát lên mâm. Thằng cháu gọi một tiếng bà ngoại."), [GENERIC_CLOSING])).toEqual([]);
  });

  it("lifeAvoidFromStories lưu đoạn kết từ phần đuôi nạp riêng, không từ phần đầu bị cắt", () => {
    const [story1] = lifeAvoidFromStories([{ title: "T", content: "Đầu. Giữa.", tail: "Giữa. Câu kết riêng của truyện." }]).stories;
    expect(story1.closing).toContain("Câu kết riêng của truyện.");
    expect(LIFE_CLOSING_TAIL_CHARS).toBeGreaterThan(0);
  });
});

describe("Script Doctor bắt kết lặp", () => {
  const paras = ["Đoạn đầu bình thường.", "Đoạn giữa bình thường.", GENERIC_CLOSING];

  it("gắn góp ý [kết lặp] vào đoạn cuối", () => {
    const issues = lifeDoctorLintIssues(paras, [GENERIC_CLOSING]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ para: 2 });
    expect(issues[0].note).toContain("[kết lặp]");
  });

  it("không có kết trước hoặc kết khác → không góp ý", () => {
    expect(lifeDoctorLintIssues(paras)).toEqual([]);
    expect(lifeDoctorLintIssues(paras, ["Bà Năm đặt hai chiếc bát lên mâm."])).toEqual([]);
  });

  it("critiqueLifeScript và lifeDoctorSettings chuyển kết trước vào góp ý của kịch bản", async () => {
    const breakdown = { plot: 20, escalation: 20, causality: 15, agency: 15, originality: 10, retention: 10, climax: 10 };
    const generateJson = vi.fn(async () => ({ breakdown, findings: [], disqualifiers: [], bibleConflicts: [], issues: [] }));
    const ai = { generateJson, generateText: vi.fn() } as unknown as Ai;
    const result = await lifeDoctorSettings(null, [GENERIC_CLOSING]).critique!(ai, { text: paras.join("\n\n"), routes: [] });
    expect(result.issues.map((i) => i.note).join()).toContain("[kết lặp]");
    const direct = await critiqueLifeScript(ai, { text: paras.join("\n\n"), routes: [], previousClosings: [GENERIC_CLOSING] });
    expect(direct.issues.some((i) => i.para === 2)).toBe(true);
  });
});
