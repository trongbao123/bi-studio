import { afterEach, describe, expect, it, vi } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { polishOpening, reviewPrompt, rewriteOpeningPrompt, type Ai } from "./editor";
import { lifeChapterPrompt, lifeOpeningCheck, lifeOpeningRules, LIFE_OPENING_WORDS, lifePacing, lifeScriptRules } from "./life";
import { lifeDoctorCriteria } from "./life-doctor";
import type { Chapter, Series } from "@/db/schema";

// 8/12/2026 chủ kênh chốt "prompt gọn": bộ ~20 luật móc câu làm văn gồng (A/B #10013). 14/12/2026 chủ kênh đổi luật MỞ ĐẦU: video mở bằng teaser 20–30 giây
// trích từ thân + câu nối, nên thân không còn bị đòi 120 từ đầu phải là cảnh tiêu đề hứa (video #8 mở 1300 ký tự tả cảnh mà AI vẫn cho qua).
/** Khoá luật mở đầu chuyện đời trong kho prompt. */
const OPENING_RULES_KEY = "life.opening_rules";

/** Pack test mà luật mở đầu chỉ có MỘT luật (marker). */
const SINGLE_RULE_PACK = { ...buildFixturePack(), [OPENING_RULES_KEY]: { list: ["[life.opening_rules#only]"] } };

afterEach(() => installPromptPack(buildFixturePack()));

describe("luật mở đầu chuyện đời theo quyết định 14/12/2026 (LIFE-OPENING-PROMISE)", () => {
  it("vẫn đúng MỘT luật; không còn đòi 120 từ đầu là cảnh tiêu đề hứa, đòi biến cố trong 1300 ký tự đầu", () => {
    installPromptPack(SINGLE_RULE_PACK);
    expect(lifeOpeningRules()).toEqual(["[life.opening_rules#only]"]);
    expect(lifePacing(11000)[0]).toBe("[life.opening_rules#only]");
    expect(lifeOpeningRules()[0]).not.toMatch(/~120 từ đầu|40 giây đầu/);
  });

  it("luật nói cảnh lời hứa diễn đầy đủ ở thân (teaser do bước hậu kỳ lấy), không bắt writer viết teaser", () => {
    expect(lifeOpeningRules()[0]).toContain("[life.opening_rules#");
    expect(lifeOpeningRules()[0]).not.toMatch(/viết (một )?đoạn teaser/);
  });

  it("không còn luật nhịp từng giây / câu sốc giây 0 / bậc thang tổn thương", () => {
    const all = [...lifePacing(11000), ...lifeScriptRules()].join("\n");
    expect(all).not.toMatch(/0–10 giây|10–30 giây|câu THOẠI nguyên văn|Bậc thang tổn thương|700–900 từ/);
    expect(lifePacing(11000).length).toBeLessThanOrEqual(6);
  });

  it("có đúng một lời mời đăng ký, không ở đầu", () => {
    const pacing = lifePacing(11000);
    const cta = pacing.filter((r) => r === "[life.pacing_subscribe]");
    expect(cta).toHaveLength(1);
    expect(pacing.indexOf(cta[0])).toBeGreaterThan(0);
  });

  it("prompt viết không ép ngôi 'tôi', không giọng mẫu, không kiểu mở đầu xoay vòng — ngôi kể theo dàn ý", () => {
    const s = { title: "Kênh", bible: "b", style: "", targetWords: 17000 } as unknown as Series;
    const ch = { number: 33, title: "T", outline: "Người kể: ngôi thứ ba" } as unknown as Chapter;
    const p = lifeChapterPrompt(s, ch);
    expect(p.system).toContain("[life.pacing_scene] 1063");
    expect(lifeChapterPrompt({ ...s, targetWords: 11000 }, ch).system).toContain("[life.pacing_scene] 688");
    expect(p.system).not.toMatch(/Kể NGÔI THỨ NHẤT|GIỌNG MẪU/);
    expect(p.system).toContain("[life.writer_system]");
    expect(p.prompt).not.toMatch(/KIỂU MỞ ĐẦU|câu sốc/);
    expect(p.prompt).not.toMatch(/mở thẳng vào cảnh biến cố mà tiêu đề hứa/);
    expect(p.prompt).toContain("[life.chapter_prompt]");
  });

  it("prompt viết có khối LỜI HỨA ĐÃ KHOÁ (tiêu đề + cảnh), cảnh lời hứa diễn thành cảnh đầy đủ trong thân, writer KHÔNG tự viết teaser (AC-2)", () => {
    const s = { title: "Kênh", bible: "b", style: "", targetWords: 11000 } as unknown as Series;
    const ch = {
      number: 4,
      title: "Mẹ Chồng Đuổi Con Dâu Ra Khỏi Nhà Giữa Trưa Nắng",
      outline: "Người kể: con dâu, xưng tôi\nLời hứa: Mẹ chồng ném va li con dâu ra sân giữa trưa nắng, cả xóm đứng nhìn.\nChữ thumbnail: MẸ CHỒNG ĐUỔI DÂU",
    } as unknown as Chapter;
    const { prompt } = lifeChapterPrompt(s, ch);
    expect(prompt).toContain("LỜI HỨA ĐÃ KHOÁ");
    expect(prompt).toContain("[life.promise_block_title] Mẹ Chồng Đuổi Con Dâu Ra Khỏi Nhà Giữa Trưa Nắng");
    expect(prompt).toContain("[life.promise_block_scene] Mẹ chồng ném va li con dâu ra sân giữa trưa nắng, cả xóm đứng nhìn.");
    expect(prompt).toContain("[life.promise_writer_rule]");
    expect(prompt).not.toMatch(/hãy viết teaser|viết đoạn trích trước/i);
  });
});

describe("biên tập viên AI chấm mở đầu chuyện đời", () => {
  const base = { system: "sys", prompt: "viết truyện" };

  it("chấm theo luật chuyện đời, vai biên tập chuyện đời — không lẫn luật bàn tay vàng", () => {
    const p = reviewPrompt("Câu mở.", lifeOpeningCheck());
    expect(p.system).toContain("[life.opening_editor]");
    for (const [i, r] of lifeOpeningRules().entries()) expect(p.prompt).toContain(`${i}. ${r}`);
    expect(p.prompt).not.toMatch(/bàn tay vàng/);
  });

  it("viết lại nêu luật chuyện đời bị hỏng", () => {
    const p = rewriteOpeningPrompt(base, "Tôi năm nay năm mươi tám tuổi.", [0], lifeOpeningCheck());
    expect(p.prompt).toContain(lifeOpeningRules()[0]);
  });

  it("mở bằng tuổi bị trượt → viết lại phần mở, giữ thân truyện", async () => {
    const generateJson = vi.fn()
      .mockResolvedValueOnce({ pass: false, failed: [0], note: "mở bằng tuổi" })
      .mockResolvedValueOnce({ pass: true, failed: [], note: "" });
    const ai: Ai = { generateJson, generateText: vi.fn().mockResolvedValue("Ngày chôn chồng xong, tôi mới biết ông ấy còn một đứa con.") } as unknown as Ai;
    // Đoạn mở đủ 450 từ (splitOpening gom tới LIFE_OPENING_WORDS từ) để phần sau là thân truyện.
    const opening = `Tôi năm nay năm mươi tám tuổi. ${"chữ ".repeat(450).trim()}`;
    const r = await polishOpening(`${opening}\n\nthân truyện`, base, ai, lifeOpeningCheck());
    expect(r).toEqual({ content: "Ngày chôn chồng xong, tôi mới biết ông ấy còn một đứa con.\n\nthân truyện", warning: null });
    expect(generateJson.mock.calls[0][0].system).toContain("[life.opening_editor]");
  });
});

describe("biên tập viên chấm đoạn mở", () => {
  it("chấm 450 từ đầu, không đòi mẹo câu sốc", () => {
    expect(lifeOpeningCheck().openingWords).toBe(LIFE_OPENING_WORDS);
    expect(LIFE_OPENING_WORDS).toBe(450);
    expect(lifeOpeningCheck().editor).toBe("[life.opening_editor]");
  });
});

describe("polishOpening với kiểm tra máy (lint)", () => {
  const base = { system: "sys", prompt: "viết truyện" };
  const opening = `Câu mở đầu. ${"chữ ".repeat(450).trim()}`;

  it("AI chấm đạt nhưng lint bắt cụm cấm → vẫn viết lại, nêu lỗi lint trong prompt viết lại", async () => {
    const generateText = vi.fn().mockResolvedValue("Mở đầu sạch.");
    const ai: Ai = { generateJson: vi.fn().mockResolvedValue({ pass: true, failed: [], note: "" }), generateText } as unknown as Ai;
    const lint = vi.fn().mockReturnValueOnce(["Có cụm bị cấm: X"]).mockReturnValue([]);
    const r = await polishOpening(`${opening}\n\nthân truyện`, base, ai, { ...lifeOpeningCheck(), lint });
    expect(r.warning).toBeNull();
    expect(r.content.startsWith("Mở đầu sạch.")).toBe(true);
    expect(generateText.mock.calls[0][0].prompt).toContain("Có cụm bị cấm: X");
  });

  it("lint vẫn lỗi sau các lượt viết lại → cảnh báo kèm lỗi lint, không ném lỗi", async () => {
    const ai: Ai = { generateJson: vi.fn().mockResolvedValue({ pass: true, failed: [], note: "" }), generateText: vi.fn().mockResolvedValue("Vẫn lỗi.") } as unknown as Ai;
    const r = await polishOpening(`${opening}\n\nthân truyện`, base, ai, { ...lifeOpeningCheck(), lint: () => ["trùng mở đầu truyện trước"] });
    expect(r.warning).toContain("trùng mở đầu truyện trước");
  });

  it("không truyền lint → hành vi cũ", async () => {
    const ai: Ai = { generateJson: vi.fn().mockResolvedValue({ pass: true, failed: [], note: "" }), generateText: vi.fn() } as unknown as Ai;
    expect(await polishOpening(`${opening}\n\nthân`, base, ai, lifeOpeningCheck())).toEqual({ content: `${opening}\n\nthân`, warning: null });
  });
});

describe("rubric/biên tập theo quyết định 14/12: thân không lặp cảnh teaser (review F4)", () => {
  it("tiêu chí retention của Script Doctor không còn đòi 'mở đầu vào thẳng cảnh tiêu đề hứa'", async () => {
    const retention = lifeDoctorCriteria().find((axis) => axis.id === "retention")!.criterion;
    expect(retention).not.toMatch(/cảnh tiêu đề hứa/);
    expect(retention).toContain("[life.doctor_criteria#");
  });

  it("biên tập mở đầu chuyện đời không đưa 'tiêu đề video — người xem bấm vào vì câu này' vào prompt chấm thân", async () => {
    const { reviewPrompt } = await import("./editor");
    const prompt = reviewPrompt("Một đoạn mở đầu.", { ...lifeOpeningCheck(), title: undefined });
    expect(prompt.prompt).not.toContain("Tiêu đề video");
    expect(lifeOpeningCheck().title).toBeUndefined();
  });
});
