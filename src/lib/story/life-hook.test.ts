import { describe, expect, it, vi } from "vitest";
import { polishOpening, reviewPrompt, rewriteOpeningPrompt, type Ai } from "./editor";
import { LIFE_EXEMPLAR, LIFE_OPENING_CHECK, LIFE_OPENING_RULES, LIFE_OPENING_WORDS, LIFE_OPENINGS, LIFE_PACING } from "./life";

// 28/11/2026: video chuyện đời mở "Tôi năm nay năm mươi tám tuổi" mất ~60% người xem trong 1–2 phút đầu (giữ chân 12,8%).
const AGE_OPENER = /^Tôi năm nay|^Tôi tên/;

describe("mở đầu chuyện đời không kéo AI về kiểu tự giới thiệu", () => {
  it("không kiểu mở đầu nào bảo mở bằng tuổi", () => {
    for (const o of LIFE_OPENINGS) expect(o).not.toMatch(/Tôi năm nay/);
  });

  it("đoạn văn mẫu (AI hay chép câu đầu) không mở bằng tuổi", () => {
    expect(LIFE_EXEMPLAR).not.toMatch(AGE_OPENER);
  });

  it("nhịp 20 giây đầu cấm rõ câu đầu là tuổi/tên", () => {
    expect(LIFE_PACING[0]).toMatch(/CẤM câu đầu là tuổi/);
  });

  it("có đúng một lời mời đăng ký giữa truyện, không ở đầu", () => {
    const cta = LIFE_PACING.filter((r) => /đăng ký kênh/.test(r));
    expect(cta).toHaveLength(1);
    expect(cta[0]).toMatch(/cuối HỒI 2/);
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

  it("viết lại chỉ nêu luật chuyện đời bị hỏng", () => {
    const p = rewriteOpeningPrompt(base, "Tôi năm nay năm mươi tám tuổi.", [0], LIFE_OPENING_CHECK);
    expect(p.prompt).toContain(LIFE_OPENING_RULES[0]);
    expect(p.prompt).not.toContain(LIFE_OPENING_RULES[1]);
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

describe("cấu trúc hook 1/12/2026: câu sốc → thế đặt cược + thoại hiện tại → ở lại cảnh hiện tại", () => {
  it("biên tập viên chấm 450 từ đầu (không phải 300)", () => {
    expect(LIFE_OPENING_CHECK.openingWords).toBe(LIFE_OPENING_WORDS);
    expect(LIFE_OPENING_WORDS).toBe(450);
  });

  it("luật cấm khối tiểu sử và hồi tưởng trước ~từ 350, hồi tưởng đầu ≤ 2 câu, sự việc thứ hai ~phút 2", () => {
    const rules = LIFE_OPENING_RULES.join("\n");
    expect(rules).toMatch(/khối tiểu sử/);
    expect(rules).toMatch(/trước từ ~350/);
    expect(rules).toMatch(/tối đa 2 câu/);
    expect(rules).toMatch(/THỨ HAI/);
    expect(rules).toMatch(/THOẠI Ở THÌ HIỆN TẠI/);
  });

  it("nhịp dựng: 0–10s / 10–30s / 30s–2 phút, và cứ ~700–900 từ một sự việc mới trong 10 phút đầu", () => {
    const pacing = LIFE_PACING.join("\n");
    expect(LIFE_PACING[0]).toMatch(/^0–10 giây/);
    expect(LIFE_PACING[1]).toMatch(/^10–30 giây/);
    expect(LIFE_PACING[2]).toMatch(/^30 giây/);
    expect(pacing).toMatch(/700–900 từ/);
    expect(pacing).not.toMatch(/cứ khoảng 1\.500 từ phải có một sự việc mới làm tình thế đổi hẳn \(/);
  });

  it("kiểu mở đầu nào cũng ở lại cảnh hiện tại, không bảo lùi về đầu chuyện", () => {
    for (const o of LIFE_OPENINGS) expect(o).not.toMatch(/rồi lùi về|quay về …|phải quay về/);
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
