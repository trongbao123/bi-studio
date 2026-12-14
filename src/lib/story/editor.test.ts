import { describe, expect, it, vi } from "vitest";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import {
  critiqueScript,
  editScript,
  polishOpening,
  type Ai,
  replaceOpening,
  reviewPrompt,
  reviseScript,
  reviseScriptPrompt,
  rewriteOpeningPrompt,
  type ScriptIssue,
  splitOpening,
} from "./editor";
import { LIFE_OPENING_CHECK } from "./life";
import { LIFE_STYLE_MASTER } from "./life-direction";
import { openingRules, wordCount } from "./prompts";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";

const para = (n: number) => Array(n).fill("từ").join(" ");
const base = { system: "S", prompt: "P" };
const chapter = `${para(320)}\n\nthân chương`;

/** AI giả: chấm theo danh sách kết quả lần lượt; viết lại trả "mở đầu mới N". */
function fakeAi(reviews: Array<{ pass: boolean; failed: number[] } | Error>) {
  let r = 0;
  let w = 0;
  const fake = {
    generateJson: vi.fn(async <T,>(): Promise<T> => {
      const x = reviews[Math.min(r++, reviews.length - 1)];
      if (x instanceof Error) throw x;
      return { ...x, note: "" } as T;
    }),
    generateText: vi.fn(async () => `mở đầu mới ${++w}`),
  };
  return fake as typeof fake & Ai;
}

/** AI giả: trả lần lượt đúng y nguyên mỗi phần tử của `responses` cho mỗi lượt gọi `generateJson` (critique/revise/fact-check khác schema nhau nên không gói lại như `fakeAi`). */
function queueAi(responses: ReadonlyArray<unknown | Error>) {
  let i = 0;
  const fake = {
    generateJson: vi.fn(async <T,>(): Promise<T> => {
      const r = responses[Math.min(i++, responses.length - 1)];
      if (r instanceof Error) throw r;
      return r as T;
    }),
    generateText: vi.fn(async () => ""),
  };
  return fake as typeof fake & Ai;
}

const script3 = "Đoạn 0 kể chuyện.\n\nĐoạn 1 kể chuyện.\n\nĐoạn 2 kể chuyện.";

describe("splitOpening", () => {
  it("gom đoạn tới ≥300 từ", () => {
    const { opening, rest } = splitOpening([para(200), para(150), para(100)].join("\n\n"));
    expect(wordCount(opening)).toBe(350);
    expect(wordCount(rest)).toBe(100);
  });
  it("chương ngắn hơn 300 từ hoặc rỗng: cả chương là mở đầu", () => {
    expect(splitOpening("ngắn thôi")).toEqual({ opening: "ngắn thôi", rest: "" });
    expect(splitOpening("")).toEqual({ opening: "", rest: "" });
  });
});

describe("replaceOpening", () => {
  it("thay đúng phần mở đầu", () => {
    expect(replaceOpening(chapter, "mở đầu mới")).toBe("mở đầu mới\n\nthân chương");
  });
  it("AI chép luôn thân thì không nhân đôi", () => {
    expect(replaceOpening(chapter, "mở đầu mới\n\nthân chương")).toBe("mở đầu mới\n\nthân chương");
  });
});

describe("prompt biên tập", () => {
  it("reviewPrompt liệt kê đủ luật có đánh số và kèm đoạn mở đầu", () => {
    const p = reviewPrompt("Câu mở.");
    openingRules().forEach((rule, i) => expect(p.prompt).toContain(`${i}. ${rule}`));
    expect(p.prompt).toContain(`[${StoryPromptKey.StoryReviewPrompt}] `);
    expect(p.prompt).toContain("Câu mở.");
  });
  it("rewriteOpeningPrompt chỉ nêu luật hỏng", () => {
    const p = rewriteOpeningPrompt(base, "mở", [0, 2]);
    const rules = openingRules();
    expect(p.prompt).toContain(`[${StoryPromptKey.StoryRewritePrompt}] `);
    expect(p.prompt).toContain(`- ${rules[0]}`);
    expect(p.prompt).toContain(`- ${rules[2]}`);
    expect(p.prompt).not.toContain(`- ${rules[1]}`);
  });
});

describe("polishOpening", () => {
  it("đạt ngay thì giữ nguyên, không viết lại", async () => {
    const ai = fakeAi([{ pass: true, failed: [] }]);
    expect(await polishOpening(chapter, base, ai)).toEqual({ content: chapter, warning: null });
    expect(ai.generateText).not.toHaveBeenCalled();
  });
  it("đạt sau 1 lần viết lại thì dùng bản mới", async () => {
    const ai = fakeAi([{ pass: false, failed: [0] }, { pass: true, failed: [] }]);
    expect(await polishOpening(chapter, base, ai)).toEqual({ content: "mở đầu mới 1\n\nthân chương", warning: null });
  });
  it("hỏng mãi: viết lại đúng 2 lần, giữ bản ít lỗi nhất và cảnh báo", async () => {
    const ai = fakeAi([{ pass: false, failed: [0, 1, 2] }, { pass: false, failed: [1] }, { pass: false, failed: [1, 2] }]);
    const r = await polishOpening(chapter, base, ai);
    expect(ai.generateText).toHaveBeenCalledTimes(2);
    expect(r.content).toBe("mở đầu mới 1\n\nthân chương");
    expect(r.warning).toMatch(/chưa đạt/);
  });
  it("[AC-2] chấm lỗi (JSON hỏng/mạng, không phải hết quota) thì giữ bản gốc NHƯNG trả cảnh báo — không bao giờ coi là đạt", async () => {
    const ai = fakeAi([new Error("bad json")]);
    const r = await polishOpening(chapter, base, ai);
    expect(r.content).toBe(chapter);
    expect(r.warning).toMatch(/lỗi/);
  });
  it("hết quota thì ném lại để daily dừng như cũ", async () => {
    const ai = fakeAi([new QuotaExhaustedError("hết lượt")]);
    await expect(polishOpening(chapter, base, ai)).rejects.toBeInstanceOf(QuotaExhaustedError);
  });
  it("chương rỗng thì không gọi AI", async () => {
    const ai = fakeAi([{ pass: true, failed: [] }]);
    expect(await polishOpening("", base, ai)).toEqual({ content: "", warning: null });
    expect(ai.generateJson).not.toHaveBeenCalled();
  });
});

describe("chương xuống dòng đơn (không có dòng trống)", () => {
  const lines = Array.from({ length: 40 }, (_, i) => `Dòng ${i} ${para(20)}`).join("\n");
  it("splitOpening vẫn cắt ~300 từ theo dòng", () => {
    const { opening, rest } = splitOpening(lines);
    expect(wordCount(opening)).toBeGreaterThanOrEqual(300);
    expect(wordCount(opening)).toBeLessThan(400);
    expect(rest.length).toBeGreaterThan(0);
  });
  it("replaceOpening giữ nguyên thân chương", () => {
    const out = replaceOpening(lines, "mở đầu mới");
    expect(out.startsWith("mở đầu mới\n\n")).toBe(true);
    expect(out).toContain("Dòng 39");
  });
  it("không bao giờ viết lại khi 'mở đầu' dài bất thường (không cắt được) — chỉ cảnh báo", async () => {
    const blob = para(2000);
    const ai = fakeAi([{ pass: false, failed: [0] }]);
    const r = await polishOpening(blob, base, ai);
    expect(ai.generateText).not.toHaveBeenCalled();
    expect(r.content).toBe(blob);
    expect(r.warning).toMatch(/chưa đạt/);
  });
});

describe("chỗ chạy biên tập viên", () => {
  it("không chạy trên Vercel (giới hạn 300 giây/lượt) — daily trên Actions mới chấm", async () => {
    const { shouldPolishOpening } = await import("./editor");
    expect(shouldPolishOpening({ VERCEL: "1" })).toBe(false);
    expect(shouldPolishOpening({ GITHUB_ACTIONS: "true" })).toBe(true);
    expect(shouldPolishOpening({})).toBe(true);
  });
});

describe("openingGateVerdict (LIFE-OPENING-GATE AC-1..AC-3)", () => {
  it("bỏ qua vì Vercel → pending (chưa chấm, không phải trượt)", async () => {
    const { openingGateVerdict } = await import("./editor");
    expect(openingGateVerdict({ warning: null, skipped: true })).toEqual({ status: "pending", reason: null });
  });
  it("có chấm, còn cảnh báo (trượt luật hoặc AI lỗi) → blocked kèm đúng lý do", async () => {
    const { openingGateVerdict } = await import("./editor");
    expect(openingGateVerdict({ warning: "Mở đầu chưa đạt: ...", skipped: false })).toEqual({ status: "blocked", reason: "Mở đầu chưa đạt: ..." });
  });
  it("đạt (không bỏ qua, không cảnh báo) → null, không chặn", async () => {
    const { openingGateVerdict } = await import("./editor");
    expect(openingGateVerdict({ warning: null, skipped: false })).toBeNull();
  });
});

describe("combineOpeningGate (gộp cổng mở đầu + cổng Critic)", () => {
  it("cả hai đạt (null) → null", async () => {
    const { combineOpeningGate } = await import("./editor");
    expect(combineOpeningGate(null, null)).toBeNull();
  });
  it("một bên blocked → giữ đúng lý do bên blocked, dù bên kia null/pending", async () => {
    const { combineOpeningGate } = await import("./editor");
    const blocked = { status: "blocked" as const, reason: "Critic dưới ngưỡng" };
    expect(combineOpeningGate(blocked, null)).toEqual(blocked);
    expect(combineOpeningGate(null, blocked)).toEqual(blocked);
    expect(combineOpeningGate({ status: "pending" as const, reason: null }, blocked)).toEqual(blocked);
  });
  it("không bên nào blocked, một bên pending → pending (chưa đủ điều kiện dựng)", async () => {
    const { combineOpeningGate } = await import("./editor");
    const pending = { status: "pending" as const, reason: null };
    expect(combineOpeningGate(pending, null)).toEqual(pending);
    expect(combineOpeningGate(null, pending)).toEqual(pending);
  });
});

describe("critiqueScript", () => {
  it("chấm điểm + góp ý theo đoạn, prompt đánh số đủ đoạn", async () => {
    const ai = queueAi([{ score: 70, issues: [{ para: 0, kind: "hook", note: "mở đầu yếu" }] }]);
    const r = await critiqueScript(ai, { text: script3, channel: "chuyen-doi", rules: ["luật 1"] });
    expect(r).toEqual({ score: 70, issues: [{ para: 0, kind: "hook", note: "mở đầu yếu" }] });
    const call = (ai.generateJson as unknown as { mock: { calls: [{ prompt: string; job: string }][] } }).mock.calls[0][0];
    expect(call.prompt).toContain("[0] Đoạn 0 kể chuyện.");
    expect(call.prompt).toContain("[2] Đoạn 2 kể chuyện.");
    expect(call.job).toBe("script-critic");
  });
});

describe("job của từng lượt gọi AI", () => {
  it("Script Editor viết lại đoạn dùng job script-doctor", async () => {
    const ai = queueAi([{ paragraphs: [{ para: 1, text: "Đoạn 1 đã sửa." }] }]);
    await reviseScript(ai, { text: script3, issues: [{ para: 1, kind: "pacing", note: "chậm" }], channel: "chuyen-doi" });
    expect(ai.generateJson).toHaveBeenCalledWith(expect.objectContaining({ job: "script-doctor" }));
  });
  it("chấm mở đầu dùng opening-grader, viết lại mở đầu dùng hook", async () => {
    const ai = fakeAi([{ pass: false, failed: [0] }, { pass: true, failed: [] }]);
    await polishOpening(chapter, base, ai);
    expect(ai.generateJson).toHaveBeenCalledWith(expect.objectContaining({ job: "opening-grader" }));
    expect(ai.generateText).toHaveBeenCalledWith(expect.objectContaining({ job: "hook" }));
  });
});

describe("reviseScript", () => {
  it("không góp ý thì giữ nguyên, không gọi AI", async () => {
    const ai = queueAi([]);
    expect(await reviseScript(ai, { text: script3, issues: [], channel: "chuyen-doi" })).toBe(script3);
    expect(ai.generateJson).not.toHaveBeenCalled();
  });
  it("chỉ đoạn có issue bị thay; số đoạn giữ nguyên", async () => {
    const ai = queueAi([{ paragraphs: [{ para: 1, text: "Đoạn 1 đã sửa." }] }]);
    const issues: ScriptIssue[] = [{ para: 1, kind: "pacing", note: "nhịp chậm" }];
    const out = await reviseScript(ai, { text: script3, issues, channel: "chuyen-doi" });
    const paras = out.split("\n\n");
    expect(paras).toHaveLength(3);
    expect(paras[0]).toBe("Đoạn 0 kể chuyện.");
    expect(paras[1]).toBe("Đoạn 1 đã sửa.");
    expect(paras[2]).toBe("Đoạn 2 kể chuyện.");
  });
  it("góp ý trỏ ra ngoài biên đoạn (AI bịa para) thì bỏ qua, giữ nguyên", async () => {
    const ai = queueAi([]);
    const issues: ScriptIssue[] = [{ para: 99, kind: "logic", note: "lạc đề" }];
    expect(await reviseScript(ai, { text: script3, issues, channel: "chuyen-doi" })).toBe(script3);
    expect(ai.generateJson).not.toHaveBeenCalled();
  });
  it("Script Editor trả thêm đoạn NGOÀI danh sách flagged (bịa para) → bỏ, chỉ nhận đúng đoạn đã hỏi", async () => {
    const ai = queueAi([
      {
        paragraphs: [
          { para: 1, text: "Đoạn 1 đã sửa." },
          { para: 2, text: "Đoạn 2 bị đổi lẻn, không có trong góp ý." },
        ],
      },
    ]);
    const issues: ScriptIssue[] = [{ para: 1, kind: "pacing", note: "nhịp chậm" }];
    const out = await reviseScript(ai, { text: script3, issues, channel: "chuyen-doi" });
    const paras = out.split("\n\n");
    expect(paras).toHaveLength(3);
    expect(paras[1]).toBe("Đoạn 1 đã sửa.");
    expect(paras[2]).toBe("Đoạn 2 kể chuyện."); // không nhận đoạn ngoài flagged set, giữ nguyên bản gốc
  });
  it("Script Editor trả đoạn sửa có xuống dòng kiểu đoạn văn mới → gộp về 1 đoạn, không đổi tổng số đoạn", async () => {
    const ai = queueAi([{ paragraphs: [{ para: 1, text: "Câu một.\n\nCâu hai lạc sang đoạn mới." }] }]);
    const issues: ScriptIssue[] = [{ para: 1, kind: "clarity", note: "rối" }];
    const out = await reviseScript(ai, { text: script3, issues, channel: "chuyen-doi" });
    const paras = out.split("\n\n");
    expect(paras).toHaveLength(3);
    expect(paras[1]).toBe("Câu một.\nCâu hai lạc sang đoạn mới.");
  });
  it("[Fix round 2] chương xuống dòng đơn (không dòng trống): đoạn sửa có \\n bên trong → gộp về 1 dòng, KHÔNG lệch số đoạn/chỉ số", async () => {
    // Không có dòng trống nào → paragraphSeparator trả "\n", mỗi dòng là 1 "đoạn" (xem paragraphs()).
    const singleNewlineScript = "Dòng 0 kể chuyện.\nDòng 1 kể chuyện.\nDòng 2 kể chuyện.";
    const ai = queueAi([{ paragraphs: [{ para: 1, text: "Câu một.\nCâu hai." }] }]); // AI lỡ trả 2 câu tách bằng \n
    const issues: ScriptIssue[] = [{ para: 1, kind: "clarity", note: "rối" }];
    const out = await reviseScript(ai, { text: singleNewlineScript, issues, channel: "chuyen-doi" });
    const paras = out.split("\n");
    expect(paras).toHaveLength(3); // không vỡ thành 4 dòng (lệch số đoạn)
    expect(paras[0]).toBe("Dòng 0 kể chuyện.");
    expect(paras[1]).toBe("Câu một. Câu hai."); // \n bên trong đổi thành khoảng trắng, không còn xuống dòng
    expect(paras[2]).toBe("Dòng 2 kể chuyện."); // đoạn sau không bị lệch chỉ số
  });
  it("[Fix round 2] Script Editor trả đoạn rỗng → giữ đoạn gốc, không để mục rỗng làm lệch số đoạn", async () => {
    const ai = queueAi([{ paragraphs: [{ para: 1, text: "   " }] }]); // rỗng (chỉ khoảng trắng)
    const issues: ScriptIssue[] = [{ para: 1, kind: "clarity", note: "rối" }];
    const out = await reviseScript(ai, { text: script3, issues, channel: "chuyen-doi" });
    const paras = out.split("\n\n");
    expect(paras).toHaveLength(3);
    expect(paras[1]).toBe("Đoạn 1 kể chuyện."); // giữ đúng đoạn gốc, không phải chuỗi rỗng
  });
});

describe("editScript", () => {
  it("Critic không góp ý gì thì giữ nguyên, không gọi Script Editor", async () => {
    const ai = queueAi([{ score: 95, issues: [] }]);
    const r = await editScript(ai, { text: script3, channel: "chuyen-doi", rules: [] });
    expect(r).toEqual({ text: script3, warning: null, critique: { score: 95, issues: [] } });
    expect(ai.generateJson).toHaveBeenCalledTimes(1);
  });
  it("[AC-7] critique tiêm vào: dùng thay Critic mặc định (không gọi critiqueScript), văn bản được truyền đúng, kết quả tiêm trả nguyên vẹn kể cả trường thêm", async () => {
    const ai = queueAi([{ paragraphs: [{ para: 2, text: "Đoạn 2 đã sửa." }] }]);
    const critique = vi.fn(async () => ({ score: 72, issues: [{ para: 2, kind: "emotion" as const, note: "nhạt" }], breakdown: { plot: 10 } }));
    const r = await editScript(ai, { text: script3, channel: "chuyen-doi", rules: [], critique });
    expect(critique).toHaveBeenCalledWith(ai, { text: script3 });
    expect(ai.generateJson).toHaveBeenCalledTimes(1);
    expect(r.text).toBe("Đoạn 0 kể chuyện.\n\nĐoạn 1 kể chuyện.\n\nĐoạn 2 đã sửa.");
    expect(r.critique).toMatchObject({ score: 72, breakdown: { plot: 10 } });
  });
  it("[AC-7] critique tiêm vào ném lỗi thường → giữ kịch bản gốc kèm warning (như Critic mặc định)", async () => {
    const ai = queueAi([]);
    const critique = vi.fn(async () => {
      throw new Error("JSON hỏng");
    });
    const r = await editScript(ai, { text: script3, channel: "chuyen-doi", rules: [], critique });
    expect(r.text).toBe(script3);
    expect(r.critique).toBeNull();
    expect(r.warning).toMatch(/JSON hỏng/);
  });
  it("có góp ý: Script Editor chỉ sửa đoạn bị chê, không chạy fact-check khi không phải lịch sử", async () => {
    const ai = queueAi([
      { score: 60, issues: [{ para: 1, kind: "emotion", note: "nhạt" }] },
      { paragraphs: [{ para: 1, text: "Đoạn 1 mới, sâu sắc hơn." }] },
    ]);
    const r = await editScript(ai, { text: script3, channel: "chuyen-doi", rules: [] });
    expect(r).toEqual({
      text: "Đoạn 0 kể chuyện.\n\nĐoạn 1 mới, sâu sắc hơn.\n\nĐoạn 2 kể chuyện.",
      warning: null,
      critique: { score: 60, issues: [{ para: 1, kind: "emotion", note: "nhạt" }] },
    });
    expect(ai.generateJson).toHaveBeenCalledTimes(2);
  });
  it("lịch sử có hồ sơ tư liệu: đoạn vừa sửa được gọi fact-check lại", async () => {
    const ai = queueAi([
      { score: 60, issues: [{ para: 1, kind: "logic", note: "thiếu mạch" }] },
      { paragraphs: [{ para: 1, text: "Đoạn 1 mới, đúng sử liệu." }] },
      { issues: [] },
    ]);
    const r = await editScript(ai, { text: script3, channel: "lich-su", rules: [], dossierText: "hồ sơ..." });
    expect(ai.generateJson).toHaveBeenCalledTimes(3);
    expect(r.text).toContain("Đoạn 1 mới, đúng sử liệu.");
    expect(r.warning).toBeNull();
  });
  it("[review round 1 #4] hết quota giữa chừng (Critic/Script Editor) → NÉM lại như polishOpening (nơi gọi coi là 'pending', không nuốt thành blocked vĩnh viễn)", async () => {
    const ai = queueAi([new QuotaExhaustedError("hết lượt")]);
    await expect(editScript(ai, { text: script3, channel: "lich-su", rules: [], dossierText: "hồ sơ..." })).rejects.toBeInstanceOf(QuotaExhaustedError);
  });
  it("lỗi AI khác (không phải quota) ở Critic/Script Editor cũng trả nguyên văn + CẢNH BÁO (không còn null)", async () => {
    const ai = queueAi([new Error("Codex CLI lỗi hạ tầng")]);
    const r = await editScript(ai, { text: script3, channel: "chuyen-doi", rules: [] });
    expect(r.text).toBe(script3);
    expect(r.warning).toMatch(/lỗi/);
    expect(r.critique).toBeNull();
  });
  it("[Critical] lịch sử: fact-check còn lỗi CHƯA GIẢI ĐƯỢC sau các vòng vá → phục hồi ĐÚNG đoạn gốc (không lưu câu chưa qua soát) + báo cảnh báo", async () => {
    const ai = queueAi([
      { score: 50, issues: [{ para: 1, kind: "logic", note: "bịa chi tiết" }] }, // critique
      { paragraphs: [{ para: 1, text: "Đoạn 1 bịa thêm chi tiết không có trong hồ sơ." }] }, // revise
      { issues: [{ quote: "câu không định vị được trong đoạn đã sửa", verdict: "khong-co", note: "hồ sơ không có", fix: "" }] }, // fact-check: quote không khớp đoạn → không tự áp được, còn lỗi mãi tới vòng cuối
    ]);
    const r = await editScript(ai, { text: script3, channel: "lich-su", rules: [], dossierText: "hồ sơ..." });
    expect(r.text).toBe(script3); // đoạn 1 phục hồi ĐÚNG bản gốc, không giữ câu Script Editor bịa
    expect(r.warning).toMatch(/lỗi sự thật/);
    expect(r.critique).not.toBeNull();
    // critique + revise + 3 vòng fact-check (FACT_FIX_ROUNDS=2, round cuối mới chốt "còn lỗi")
    expect(ai.generateJson).toHaveBeenCalledTimes(5);
  });
  it("[Alignment] đoạn sửa có xuống dòng ĐƠN bên trong (không phải dòng trống) — fact-check xoá câu sai vẫn giữ ĐỦ các dòng, không lấy nhầm dòng đầu", async () => {
    const scriptMultiline = "Đoạn 0 kể chuyện.\n\nDòng 1 giữ nguyên.\nDòng 2 bình thường.\n\nĐoạn 2 kể chuyện.";
    const ai = queueAi([
      { score: 50, issues: [{ para: 1, kind: "logic", note: "bịa chi tiết" }] }, // critique
      { paragraphs: [{ para: 1, text: "Dòng 1 giữ nguyên.\nDòng 2 có chi tiết bịa cần xoá." }] }, // revise: 2 dòng trong CÙNG 1 đoạn
      { issues: [{ quote: "có chi tiết bịa cần xoá", verdict: "khong-co", note: "hồ sơ không có", fix: "" }] }, // fact-check vòng 0: xoá câu sai
      { issues: [] }, // fact-check vòng 1: đã sạch, chốt
    ]);
    const r = await editScript(ai, { text: scriptMultiline, channel: "lich-su", rules: [], dossierText: "hồ sơ..." });
    const paras = r.text.split("\n\n");
    expect(paras).toHaveLength(3);
    // Cả 2 dòng còn đủ (không chỉ lấy "Dòng 1 giữ nguyên." rồi bỏ mất dòng 2 do tách nhầm theo dòng đơn).
    expect(paras[1]).toBe("Dòng 1 giữ nguyên.\nDòng 2.");
    expect(r.warning).toBeNull();
  });
  it("giữ ranh giới đoạn khi fact-check chèn xuống dòng vào câu sửa", async () => {
    const text = "Đoạn đầu.\nĐoạn giữa.\nĐoạn cuối.";
    const ai = queueAi([
      { score: 50, issues: [{ para: 1, kind: "logic", note: "thiếu bối cảnh" }] },
      { paragraphs: [{ para: 1, text: "Câu cần soát." }] },
      { issues: [{ quote: "Câu cần soát.", verdict: "khong-co", note: "sai dữ kiện", fix: "Câu đúng.\nCâu bổ sung." }] },
      { issues: [] },
    ]);
    const result = await editScript(ai, { text, channel: "lich-su", rules: [], dossierText: "hồ sơ" });
    expect(result.text).toBe("Đoạn đầu.\nCâu đúng. Câu bổ sung.\nĐoạn cuối.");
  });
  it("[Fix round 2] lịch sử: fact-check xoá SẠCH nội dung đoạn (fix rỗng xoá hết câu) → giữ đoạn gốc, không để mục rỗng", async () => {
    const ai = queueAi([
      { score: 50, issues: [{ para: 1, kind: "logic", note: "bịa chi tiết" }] }, // critique
      { paragraphs: [{ para: 1, text: "Toàn bộ đoạn này là chi tiết bịa không có căn cứ." }] }, // revise
      { issues: [{ quote: "Toàn bộ đoạn này là chi tiết bịa không có căn cứ.", verdict: "khong-co", note: "hồ sơ không có", fix: "" }] }, // fact-check vòng 0: xoá cả câu
      { issues: [] }, // fact-check vòng 1: sạch, chốt — nhưng câu đã bị xoá hết, đoạn rỗng
    ]);
    const r = await editScript(ai, { text: script3, channel: "lich-su", rules: [], dossierText: "hồ sơ..." });
    expect(r.text).toBe(script3); // đoạn 1 rỗng sau soát → giữ ĐÚNG đoạn gốc, không mất 1 đoạn
    expect(r.text.split("\n\n")).toHaveLength(3);
    expect(r.warning).toBeNull(); // không phải lỗi sự thật còn sót — chỉ là đoạn sửa bị xoá hết, không có gì để cảnh báo
  });
});

describe("chấm mở đầu theo lời hứa của tiêu đề", () => {
  it("có title thì prompt chấm kèm tiêu đề; không có thì như cũ", async () => {
    const { reviewPrompt, xianxiaOpeningCheck } = await import("./editor");
    const titleBlock = `[${StoryPromptKey.StoryReviewTitleBlock}]`;
    expect(reviewPrompt("mở đầu", { ...xianxiaOpeningCheck(), title: "Con Dâu Đuổi Mẹ Chồng Ra Khỏi Nhà" }).prompt).toContain(`${titleBlock} Con Dâu Đuổi Mẹ Chồng Ra Khỏi Nhà`);
    expect(reviewPrompt("mở đầu", xianxiaOpeningCheck()).prompt).not.toContain(titleBlock);
    expect(xianxiaOpeningCheck().editor).toBe(`[${StoryPromptKey.XianxiaEditorRole}]`);
  });
});

it("chỉ đưa chuẩn văn phong chuyện đời vào lượt sửa của kênh này", () => {
  expect(reviseScriptPrompt("chuyen-doi", []).prompt).toContain(LIFE_STYLE_MASTER);
  expect(reviseScriptPrompt("lich-su", []).prompt).not.toContain(LIFE_STYLE_MASTER);
  expect(rewriteOpeningPrompt(base, chapter, [0], LIFE_OPENING_CHECK).system).toContain(LIFE_STYLE_MASTER);
  expect(rewriteOpeningPrompt(base, chapter, [0]).system).toBe(base.system);
});
