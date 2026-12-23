import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TextProvider } from "@/lib/ai/types";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { PromptPackError } from "@/lib/prompts/errors";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { applyFactFixes, auditScriptFacts, FACT_FIX_ROUNDS, factCheckPrompt, factCheckScript, mentionIssues, referenceMentionIssues } from "./fact-check";
import type { FactIssue } from "./history-types";

afterEach(() => {
  installPromptPack(buildFixturePack());
});

/** Pack fixture bỏ đi một khoá, dùng để kiểm pack thiếu khoá. */
function packWithout(key: StoryPromptKey) {
  const entries = Object.entries(buildFixturePack());
  const kept = entries.filter(([name]) => name !== key);

  return Object.fromEntries(kept);
}

const issue = (quote: string, fix: string): FactIssue => ({ quote, verdict: "mau-thuan", note: "sai năm", fix });

/** AI giả: mỗi lần soát trả lần lượt các danh sách lỗi định sẵn. */
function fakeAi(...rounds: FactIssue[][]) {
  const generateJson = vi.fn();
  for (const issues of rounds) generateJson.mockResolvedValueOnce({ issues });
  return { ai: { name: "fake", generateText: vi.fn(), generateJson } as unknown as TextProvider, generateJson };
}

describe("vá kịch bản theo lỗi sự thật", () => {
  it("thay đúng câu sai bằng câu sửa", () => {
    expect(applyFactFixes("Năm 939 Ngô Quyền thắng. Trời mưa.", [issue("Năm 939", "Năm 938")])).toBe("Năm 938 Ngô Quyền thắng. Trời mưa.");
  });
  it("câu sửa rỗng → xoá câu, không để lại hai khoảng trắng", () => {
    const out = applyFactFixes("Năm 938 Ngô Quyền thắng. Trời mưa. Hết.", [issue(" Trời mưa.", "")]);
    expect(out).not.toContain("Trời mưa");
    expect(out).not.toMatch(/ {2}/);
  });
  it("câu AI trích không khớp nguyên văn → giữ nguyên kịch bản", () => {
    expect(applyFactFixes("Năm 938.", [issue("Năm 1000", "x")])).toBe("Năm 938.");
  });
});

describe("soát sự thật nhiều vòng", () => {
  it("gọi AI với job fact-check", async () => {
    const { ai, generateJson } = fakeAi([]);
    await factCheckScript(ai, "Năm 938.", "HỒ SƠ");
    expect(generateJson).toHaveBeenCalledWith(expect.objectContaining({ job: "fact-check" }));
  });
  it("lỗi được vá ở vòng 1, vòng 2 sạch → đạt", async () => {
    const { ai, generateJson } = fakeAi([issue("Năm 939", "Năm 938")], []);
    const r = await factCheckScript(ai, "Năm 939 Ngô Quyền thắng.", "HỒ SƠ");
    expect(r.issues).toEqual([]);
    expect(r.script).toBe("Năm 938 Ngô Quyền thắng.");
    expect(generateJson).toHaveBeenCalledTimes(2);
  });
  it("lỗi mãi không hết → dừng sau 1 + FACT_FIX_ROUNDS lần soát, trả lỗi của lần cuối", async () => {
    const last = [issue("không có", "x")];
    const { ai, generateJson } = fakeAi([issue("a", "b")], [issue("c", "d")], last);
    const r = await factCheckScript(ai, "kịch bản", "HỒ SƠ");
    expect(generateJson).toHaveBeenCalledTimes(1 + FACT_FIX_ROUNDS);
    expect(r.issues).toEqual(last);
  });
  it("vòng cuối còn lỗi nhưng định vị được câu → áp câu sửa luôn, đạt (không gác cả kịch bản vì vài câu)", async () => {
    const last = [issue("Ông tích trữ lương thảo, luyện binh.", "Ông luyện binh."), issue(" Hai mươi hai ngày ở biên ải.", "")];
    const { ai } = fakeAi([issue("x", "y")], [issue("x", "y")], last);
    const r = await factCheckScript(ai, "Ông tích trữ lương thảo, luyện binh. Hai mươi hai ngày ở biên ải. Hết.", "HỒ SƠ");
    expect(r.issues).toEqual([]);
    expect(r.script).toBe("Ông luyện binh. Hết.");
  });
  it("vòng cuối: lỗi định vị được thì sửa, lỗi không định vị được thì giữ lại (chờ sửa)", async () => {
    const lost = issue("câu không có trong kịch bản", "x");
    const { ai } = fakeAi([issue("x", "y")], [issue("x", "y")], [issue("Năm 939", "Năm 938"), lost]);
    const r = await factCheckScript(ai, "Năm 939 Ngô Quyền thắng.", "HỒ SƠ");
    expect(r.script).toBe("Năm 938 Ngô Quyền thắng.");
    expect(r.issues).toEqual([lost]);
  });
  it("prompt soát chứa nguyên kịch bản và hồ sơ", () => {
    const p = factCheckPrompt("KỊCH BẢN XYZ", "HỒ SƠ ABC");
    expect(p.system).toBe(`[${StoryPromptKey.HistoryFactCheckSystem}]`);
    expect(p.prompt).toBe(`[${StoryPromptKey.HistoryFactCheckPrompt}] HỒ SƠ ABC KỊCH BẢN XYZ`);
  });
  it("pack thiếu khoá prompt soát bị chặn ngay lúc cài, nêu đúng tên khoá (AC-2)", () => {
    const pack = packWithout(StoryPromptKey.HistoryFactCheckPrompt);
    expect(() => installPromptPack(pack)).toThrow(PromptPackError);
    expect(() => installPromptPack(pack)).toThrow(StoryPromptKey.HistoryFactCheckPrompt);
  });

  it("prompt soát giới hạn số lỗi và đủ chỗ trả lời", async () => {
    const { ai, generateJson } = fakeAi([]);
    await factCheckScript(ai, "k", "h");
    expect(generateJson.mock.calls[0][0].maxOutputTokens).toBeGreaterThanOrEqual(32000);
  });
});

/** Danh sách tên nguồn tra cứu giả của test (chỉ từ chung, không phải lexicon thật). */
const FAKE_REFERENCE_TERMS = ["Wikipedia", "bách khoa", "hồ sơ", "Britannica"];

describe("lời kể không được nêu tên nguồn tra cứu", () => {
  beforeEach(() => {
    installPromptPack({ ...buildFixturePack(), [StoryPromptKey.HistoryReferenceMentions]: { list: FAKE_REFERENCE_TERMS } });
  });

  it("bắt câu nhắc Wikipedia / bách khoa / hồ sơ / tư liệu / tên trang web; câu nêu sử liệu gốc thì cho qua", () => {
    const script = [
      "Theo bách khoa Wikipedia tiếng Việt, quân Thanh mất 3 ngày.",
      "Hồ sơ còn giữ một bài hịch.",
      "Theo Britannica, trận đánh kéo dài một ngày.",
      "Đại Việt sử ký toàn thư chép rằng vua tự cầm quân.",
      "Quân Tây Sơn vượt sông lúc nửa đêm.",
    ].join(" ");
    const issues = referenceMentionIssues(script);
    expect(issues.map((i) => i.quote)).toEqual([
      "Theo bách khoa Wikipedia tiếng Việt, quân Thanh mất 3 ngày.",
      "Hồ sơ còn giữ một bài hịch.",
      "Theo Britannica, trận đánh kéo dài một ngày.",
    ]);
  });

  it("còn câu nêu tên nguồn sau mọi vòng soát → giữ lại thành lỗi (chờ sửa)", async () => {
    const { ai } = fakeAi([], []);
    const r = await factCheckScript(ai, "Theo Wikipedia tiếng Anh, trận đánh diễn ra năm 1789.", "h");
    expect(r.issues.map((i) => i.quote)).toEqual(["Theo Wikipedia tiếng Anh, trận đánh diễn ra năm 1789."]);
  });

  it("danh sách tên nguồn tra cứu đọc từ kho (pack giả: marker không khớp câu thường)", () => {
    installPromptPack({ ...buildFixturePack(), [StoryPromptKey.HistoryReferenceMentions]: { list: ["nguồn thử"] } });
    const issues = referenceMentionIssues("Ông dẫn quân ra trận. Theo nguồn thử, quân hai bên bằng nhau.");
    const quotes = issues.map((i) => i.quote);

    expect(quotes).toEqual(["Theo nguồn thử, quân hai bên bằng nhau."]);
    expect(referenceMentionIssues("Theo Wikipedia, trận đánh diễn ra.")).toEqual([]);
  });
});


describe("soát theo tham số riêng của kênh", () => {
  const prompt = ({ script }: { script: string }) => ({ system: "S", prompt: script });
  const recheck = {};
  const threeRounds = () => fakeAi([issue("a", "b")], [issue("b", "c")], [issue("c", "d")]);

  it("mặc định của lịch sử không đổi: lượt cuối vá thẳng, không soát thêm, không gửi signal", async () => {
    const { ai, generateJson } = threeRounds();

    expect(await factCheckScript(ai, "a", "HỒ SƠ")).toEqual({ script: "d", issues: [] });
    expect(generateJson).toHaveBeenCalledTimes(3);
    expect(generateJson.mock.calls[0][0]).not.toHaveProperty("signal");
  });

  it("soát lại bản vá: lượt cuối còn lỗi thì trả lỗi, không vá", async () => {
    const { ai } = threeRounds();
    const checked = await auditScriptFacts({ ai, script: "a", dossierText: "HỒ SƠ", prompt, mentions: [], recheck });

    expect(checked).toEqual({ script: "c", issues: [issue("c", "d")] });
  });

  it("dùng prompt và danh sách cấm truyền vào, không đọc khoá lịch sử", async () => {
    installPromptPack(packWithout(StoryPromptKey.HistoryReferenceMentions), {});
    const { ai, generateJson } = fakeAi([], []);
    const script = "Trong mã tin có ghi. Theo BBC thì đúng.";
    const checked = await auditScriptFacts({ ai, script, dossierText: "HỒ SƠ", prompt, mentions: ["mã tin"], recheck });

    expect(checked).toEqual({ script: " Theo BBC thì đúng.", issues: [] });
    expect(generateJson.mock.calls[0][0]).toMatchObject({ system: "S", job: "fact-check" });
  });

  it("danh sách cấm rỗng không coi mọi câu là lỗi", () => {
    expect(mentionIssues({ script: "Một câu. Hai câu.", words: [] })).toEqual([]);
  });

  it("gọi beforeCall trước mỗi lượt và lỗi của nó dừng vòng soát", async () => {
    const { ai, generateJson } = fakeAi([issue("a", "b")], []);
    const beforeCall = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("mất quyền"));
    const request = { ai, script: "a", dossierText: "HỒ SƠ", prompt, mentions: [], recheck, beforeCall };

    await expect(auditScriptFacts(request)).rejects.toThrow("mất quyền");
    expect(generateJson).toHaveBeenCalledTimes(1);
  });
});

describe("không bắt nhầm từ thường", () => {
  it("'thời tuổi trẻ', 'thanh niên trai tráng' không phải tên báo", () => {
    expect(referenceMentionIssues("Thời tuổi trẻ, ông dẫn thanh niên trai tráng ra trận.")).toEqual([]);
  });
});
