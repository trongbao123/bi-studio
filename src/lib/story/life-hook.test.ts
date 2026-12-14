import { describe, expect, it, vi } from "vitest";
import { polishOpening, reviewPrompt, rewriteOpeningPrompt, type Ai } from "./editor";
import { lifeChapterPrompt, LIFE_OPENING_CHECK, LIFE_OPENING_RULES, LIFE_OPENING_WORDS, lifePacing, LIFE_SCRIPT_RULES } from "./life";
import type { Chapter, Series } from "@/db/schema";

// 8/12/2026 chủ kênh chốt "prompt gọn": bộ ~20 luật móc câu làm văn gồng (A/B #10013). 14/12/2026 chủ kênh đổi luật MỞ ĐẦU: video mở bằng teaser 20–30 giây
// trích từ thân + câu nối, nên thân không còn bị đòi 120 từ đầu phải là cảnh tiêu đề hứa (video #8 mở 1300 ký tự tả cảnh mà AI vẫn cho qua).
describe("luật mở đầu chuyện đời theo quyết định 14/12/2026 (LIFE-OPENING-PROMISE)", () => {
  it("vẫn đúng MỘT luật; không còn đòi 120 từ đầu là cảnh tiêu đề hứa, đòi biến cố trong 1300 ký tự đầu", () => {
    expect(LIFE_OPENING_RULES).toHaveLength(1);
    expect(LIFE_OPENING_RULES[0]).not.toMatch(/~120 từ đầu|40 giây đầu/);
    expect(LIFE_OPENING_RULES[0]).toMatch(/1300 ký tự/);
    expect(LIFE_OPENING_RULES[0]).toMatch(/biến cố/);
    expect(LIFE_OPENING_RULES[0]).toMatch(/không mở bằng lý lịch/);
    expect(LIFE_OPENING_RULES[0]).toMatch(/không mẹo câu thoại sốc/);
  });

  it("luật nói cảnh lời hứa diễn đầy đủ ở thân (teaser do bước hậu kỳ lấy), không bắt writer viết teaser", () => {
    expect(LIFE_OPENING_RULES[0]).toMatch(/lời hứa/);
    expect(LIFE_OPENING_RULES[0]).not.toMatch(/viết (một )?đoạn teaser/);
  });

  it("không còn luật nhịp từng giây / câu sốc giây 0 / bậc thang tổn thương", () => {
    const all = [...lifePacing(11000), ...LIFE_SCRIPT_RULES].join("\n");
    expect(all).not.toMatch(/0–10 giây|10–30 giây|câu THOẠI nguyên văn|Bậc thang tổn thương|700–900 từ/);
    expect(lifePacing(11000).length).toBeLessThanOrEqual(6);
  });

  it("có đúng một lời mời đăng ký, không ở đầu", () => {
    const cta = lifePacing(11000).filter((r) => /đăng ký kênh/.test(r));
    expect(cta).toHaveLength(1);
    expect(cta[0]).toMatch(/cuối phần đầu truyện/);
  });

  it("prompt viết không ép ngôi 'tôi', không giọng mẫu, không kiểu mở đầu xoay vòng — ngôi kể theo dàn ý", () => {
    const s = { title: "Kênh", bible: "b", style: "", targetWords: 17000 } as unknown as Series;
    const ch = { number: 33, title: "T", outline: "Người kể: ngôi thứ ba" } as unknown as Chapter;
    const p = lifeChapterPrompt(s, ch);
    expect(p.system).toContain("~1063 từ");
    expect(lifeChapterPrompt({ ...s, targetWords: 11000 }, ch).system).toContain("~688 từ");
    expect(p.system).not.toMatch(/Kể NGÔI THỨ NHẤT|GIỌNG MẪU/);
    expect(p.system).toMatch(/theo dòng "Người kể" của dàn ý/);
    expect(p.prompt).not.toMatch(/KIỂU MỞ ĐẦU|câu sốc/);
    expect(p.prompt).not.toMatch(/mở thẳng vào cảnh biến cố mà tiêu đề hứa/);
    expect(p.prompt).toMatch(/1300 ký tự đầu/);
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
    expect(prompt).toContain("Tiêu đề video: Mẹ Chồng Đuổi Con Dâu Ra Khỏi Nhà Giữa Trưa Nắng");
    expect(prompt).toContain("Cảnh tiêu đề hứa: Mẹ chồng ném va li con dâu ra sân giữa trưa nắng, cả xóm đứng nhìn.");
    expect(prompt).toMatch(/CẢNH ĐẦY ĐỦ/);
    expect(prompt).toMatch(/KHÔNG tự viết (đoạn )?teaser/);
    expect(prompt).not.toMatch(/hãy viết teaser|viết đoạn trích trước/i);
  });
});

describe("biên tập viên AI chấm mở đầu chuyện đời", () => {
  const base = { system: "sys", prompt: "viết truyện" };

  it("chấm theo luật chuyện đời, vai biên tập chuyện đời — không lẫn luật bàn tay vàng", () => {
    const p = reviewPrompt("Câu mở.", LIFE_OPENING_CHECK);
    expect(p.system).toMatch(/chuyện đời/);
    for (const [i, r] of LIFE_OPENING_RULES.entries()) expect(p.prompt).toContain(`${i}. ${r}`);
    expect(p.prompt).not.toMatch(/bàn tay vàng/);
  });

  it("viết lại nêu luật chuyện đời bị hỏng", () => {
    const p = rewriteOpeningPrompt(base, "Tôi năm nay năm mươi tám tuổi.", [0], LIFE_OPENING_CHECK);
    expect(p.prompt).toContain(LIFE_OPENING_RULES[0]);
  });

  it("mở bằng tuổi bị trượt → viết lại phần mở, giữ thân truyện", async () => {
    const generateJson = vi.fn()
      .mockResolvedValueOnce({ pass: false, failed: [0], note: "mở bằng tuổi" })
      .mockResolvedValueOnce({ pass: true, failed: [], note: "" });
    const ai: Ai = { generateJson, generateText: vi.fn().mockResolvedValue("Ngày chôn chồng xong, tôi mới biết ông ấy còn một đứa con.") } as unknown as Ai;
    // Đoạn mở đủ 450 từ (splitOpening gom tới LIFE_OPENING_WORDS từ) để phần sau là thân truyện.
    const opening = `Tôi năm nay năm mươi tám tuổi. ${"chữ ".repeat(450).trim()}`;
    const r = await polishOpening(`${opening}\n\nthân truyện`, base, ai, LIFE_OPENING_CHECK);
    expect(r).toEqual({ content: "Ngày chôn chồng xong, tôi mới biết ông ấy còn một đứa con.\n\nthân truyện", warning: null });
    expect(generateJson.mock.calls[0][0].system).toMatch(/chuyện đời/);
  });
});

describe("biên tập viên chấm đoạn mở", () => {
  it("chấm 450 từ đầu, không đòi mẹo câu sốc", () => {
    expect(LIFE_OPENING_CHECK.openingWords).toBe(LIFE_OPENING_WORDS);
    expect(LIFE_OPENING_WORDS).toBe(450);
    expect(LIFE_OPENING_CHECK.editor).toMatch(/KHÔNG đòi mẹo câu sốc/);
  });
});

describe("polishOpening với kiểm tra máy (lint)", () => {
  const base = { system: "sys", prompt: "viết truyện" };
  const opening = `Câu mở đầu. ${"chữ ".repeat(450).trim()}`;

  it("AI chấm đạt nhưng lint bắt cụm cấm → vẫn viết lại, nêu lỗi lint trong prompt viết lại", async () => {
    const generateText = vi.fn().mockResolvedValue("Mở đầu sạch.");
    const ai: Ai = { generateJson: vi.fn().mockResolvedValue({ pass: true, failed: [], note: "" }), generateText } as unknown as Ai;
    const lint = vi.fn().mockReturnValueOnce(["Có cụm bị cấm: X"]).mockReturnValue([]);
    const r = await polishOpening(`${opening}\n\nthân truyện`, base, ai, { ...LIFE_OPENING_CHECK, lint });
    expect(r.warning).toBeNull();
    expect(r.content.startsWith("Mở đầu sạch.")).toBe(true);
    expect(generateText.mock.calls[0][0].prompt).toContain("Có cụm bị cấm: X");
  });

  it("lint vẫn lỗi sau các lượt viết lại → cảnh báo kèm lỗi lint, không ném lỗi", async () => {
    const ai: Ai = { generateJson: vi.fn().mockResolvedValue({ pass: true, failed: [], note: "" }), generateText: vi.fn().mockResolvedValue("Vẫn lỗi.") } as unknown as Ai;
    const r = await polishOpening(`${opening}\n\nthân truyện`, base, ai, { ...LIFE_OPENING_CHECK, lint: () => ["trùng mở đầu truyện trước"] });
    expect(r.warning).toContain("trùng mở đầu truyện trước");
  });

  it("không truyền lint → hành vi cũ", async () => {
    const ai: Ai = { generateJson: vi.fn().mockResolvedValue({ pass: true, failed: [], note: "" }), generateText: vi.fn() } as unknown as Ai;
    expect(await polishOpening(`${opening}\n\nthân`, base, ai, LIFE_OPENING_CHECK)).toEqual({ content: `${opening}\n\nthân`, warning: null });
  });
});

describe("rubric/biên tập theo quyết định 14/12: thân không lặp cảnh teaser (review F4)", () => {
  it("tiêu chí retention của Script Doctor không còn đòi 'mở đầu vào thẳng cảnh tiêu đề hứa'", async () => {
    const { LIFE_DOCTOR_RUBRIC } = await import("./life-doctor");
    const retention = LIFE_DOCTOR_RUBRIC.find((axis) => axis.id === "retention")!.criterion;
    expect(retention).not.toMatch(/cảnh tiêu đề hứa/);
    expect(retention).toMatch(/1300/);
    expect(retention).toMatch(/không lặp/i);
  });

  it("biên tập mở đầu chuyện đời không đưa 'tiêu đề video — người xem bấm vào vì câu này' vào prompt chấm thân", async () => {
    const { reviewPrompt } = await import("./editor");
    const prompt = reviewPrompt("Một đoạn mở đầu.", { ...LIFE_OPENING_CHECK, title: undefined });
    expect(prompt.prompt).not.toContain("Tiêu đề video");
    expect(LIFE_OPENING_CHECK.title).toBeUndefined();
  });
});
