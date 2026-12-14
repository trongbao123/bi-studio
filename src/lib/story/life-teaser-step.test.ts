import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { Ai } from "./editor";
import { attachLifeTeaser, LIFE_TEASER_PROMPT_MAX_CHARS } from "./life-teaser-step";
import { assembleLifeTeaser, splitLifeTeaser } from "./life-teaser";
import { lifePromiseOf } from "./life-promise";

/** Lexicon riêng cho test: mục ngắn hoặc từ chung, không phải lexicon thật. */
const TEST_LEXICON = {
  "life.teaser_conflict_terms": { list: ["quát", "tát", "đuổi", "ném"] },
  "life.teaser_turn_terms": { list: ["bỗng", "reo"] },
  "life.bridge_time_terms": { list: ["hôm ấy", "cái đêm", "mười năm trước"] },
  "life.bridge_cause_terms": { list: ["để hiểu", "kể lại", "bắt đầu từ"] },
  "life.bridge_stop_words": { list: ["tôi", "những", "nhưng"] },
};

beforeEach(() => installPromptPack({ ...buildFixturePack(), ...TEST_LEXICON }));
afterEach(() => installPromptPack(buildFixturePack()));

const PROMISE = lifePromiseOf({
  title: "Mẹ Chồng Đuổi Con Dâu Ra Khỏi Nhà Giữa Trưa Nắng",
  outline: "Người kể: con dâu, xưng tôi\nLời hứa: Mẹ chồng ném va li con dâu ra sân giữa trưa nắng, cả xóm đứng nhìn.",
});

const TEASER =
  "“Cút ra khỏi nhà tôi ngay!” Mẹ chồng tôi quát lên, ném chiếc va li của tôi xuống sân. Cả xóm đứng nhìn, còn chồng tôi thì cúi mặt, không nói nổi một lời bênh vợ. Tôi đứng giữa trời nắng gắt, tay run bần bật, nhìn cánh cổng sắt khép lại sau lưng.";
const BRIDGE = "Nhưng để hiểu vì sao tôi phải đứng ngoài cổng hôm ấy, phải kể lại từ cái đêm tôi về làm dâu nhà này.";
const filler = (count: number, tag: string) => Array.from({ length: count }, (_, i) => `Đoạn ${tag} số ${i} kể thêm một chi tiết về căn nhà cũ và buổi chiều ${i}.`);
const BODY = ["Bỗng có tiếng gõ cửa dồn dập vang lên giữa đêm khuya.", ...filler(30, "đầu"), TEASER, ...filler(30, "cuối")].join("\n\n");

/** AI giả trả lần lượt các kết quả (hoặc ném lỗi) cho generateJson. */
function fakeAi(...replies: (unknown | Error)[]) {
  const generateJson = vi.fn();
  for (const reply of replies) {
    if (reply instanceof Error) generateJson.mockRejectedValueOnce(reply);
    else generateJson.mockResolvedValueOnce(reply);
  }
  const ai = { generateJson, generateText: vi.fn() } as unknown as Ai;
  return { ai, generateJson };
}

const GOOD = { excerpt: TEASER.slice(0, 200), bridge: BRIDGE };
const input = (ai: Ai, content = BODY) => ({ content, promise: PROMISE, narratorFirstPerson: true, ai });

describe("attachLifeTeaser — AC-4 bước teaser chọn đoạn trích nguyên văn ở nửa sau thân", () => {
  it("đạt ngay lượt 1: ghép teaser + câu nối + thân, gọi job hook (Mở đầu / hook) tier quality", async () => {
    const { ai, generateJson } = fakeAi(GOOD);
    const result = await attachLifeTeaser(input(ai));
    expect(result.warning).toBeNull();
    expect(result.content).toBe(assembleLifeTeaser(TEASER, BRIDGE, BODY));
    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(generateJson.mock.calls[0][0]).toMatchObject({ job: "hook", tier: "quality" });
  });

  it("prompt có lời hứa khoá, thân truyện, yêu cầu nối về đầu truyện, ngôi kể", async () => {
    const { ai, generateJson } = fakeAi(GOOD);
    await attachLifeTeaser(input(ai));
    const { prompt } = generateJson.mock.calls[0][0] as { prompt: string };
    expect(prompt).toContain(PROMISE.title);
    expect(prompt).toContain(PROMISE.scene);
    expect(prompt).toContain("[life.teaser_step_prompt]");
    expect(prompt).toContain("[life.teaser_step_narrator_first]");
    expect(prompt).toContain("Bỗng có tiếng gõ cửa");
  });

  it("excerpt không có trong thân → thử lại kèm lỗi máy rồi đạt", async () => {
    const { ai, generateJson } = fakeAi({ excerpt: "Một đoạn hoàn toàn bịa đặt không hề có trong truyện nên không thể khớp ở bất kỳ đâu hết cả.", bridge: BRIDGE }, GOOD);
    const result = await attachLifeTeaser(input(ai));
    expect(result.warning).toBeNull();
    expect(generateJson).toHaveBeenCalledTimes(2);
    expect((generateJson.mock.calls[1][0] as { prompt: string }).prompt).toContain("[life.teaser_step_excerpt_missing]");
  });

  it("câu nối thiếu mốc thời gian/nhân quả → thử lại với lỗi C3", async () => {
    const weak = { excerpt: GOOD.excerpt, bridge: "Mọi chuyện rồi cũng diễn ra như vậy thôi mà, chẳng ai ngờ tới điều đó, tôi nghĩ vậy." };
    const { ai, generateJson } = fakeAi(weak, GOOD);
    const result = await attachLifeTeaser(input(ai));
    expect(result.warning).toBeNull();
    expect((generateJson.mock.calls[1][0] as { prompt: string }).prompt).toContain("[life.teaser_issue_bridge_anchor]");
  });

  it("AI ném lỗi thường ở lượt 1 → tính là lượt trượt, lượt 2 đạt", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { ai } = fakeAi(new Error("503 overloaded"), GOOD);
    expect((await attachLifeTeaser(input(ai))).warning).toBeNull();
    warn.mockRestore();
  });

  it("trượt cả 3 lượt (1 + MAX_REWRITES 2) → warning 'Teaser: …', content giữ nguyên THÂN (không teaser dở)", async () => {
    const bad = { excerpt: GOOD.excerpt, bridge: "Ngắn quá." };
    const { ai, generateJson } = fakeAi(bad, bad, bad);
    const result = await attachLifeTeaser(input(ai));
    expect(generateJson).toHaveBeenCalledTimes(3);
    expect(result.warning).toMatch(/^Teaser: /);
    expect(result.warning).toContain("[life.teaser_issue_bridge_length]");
    expect(result.content).toBe(BODY);
  });

  it("hết quota → ném QuotaExhaustedError, không nuốt", async () => {
    const { ai } = fakeAi(new QuotaExhaustedError("hết quota"));
    await expect(attachLifeTeaser(input(ai))).rejects.toBeInstanceOf(QuotaExhaustedError);
  });
});

describe("attachLifeTeaser — AC-5 idempotent: bóc teaser cũ trước khi gắn mới", () => {
  it("chạy 2 lần liên tiếp → vẫn đúng 1 teaser, thân không đổi", async () => {
    const first = await attachLifeTeaser(input(fakeAi(GOOD).ai));
    const second = await attachLifeTeaser(input(fakeAi(GOOD).ai, first.content));
    expect(second.content).toBe(first.content);
    const parts = splitLifeTeaser(second.content);
    expect(parts.body).toBe(BODY);
    expect(parts.teaser).toBe(TEASER);
  });

  it("content đã có teaser cũ nhưng thân đổi làm teaser không còn trong thân, AI chọn đoạn khác → teaser cũ bị thay, không dồn 2 teaser", async () => {
    const stale = assembleLifeTeaser(TEASER, BRIDGE, BODY.replace(TEASER, "Một đoạn khác hẳn thay chỗ cao trào cũ."));
    const other = "“Anh nói thật đi, đã bao lâu rồi?” Tôi hỏi, giọng run lên. Chồng tôi im lặng rất lâu, rồi mới đặt chiếc điện thoại xuống bàn, đẩy về phía tôi mà không dám nhìn thẳng. Mẹ chồng tôi đứng sau lưng anh, mặt tái đi, tay bấu chặt vào thành ghế.";
    const body = BODY.replace(TEASER, `Một đoạn khác hẳn thay chỗ cao trào cũ.\n\n${other}`);
    const staleWithOther = assembleLifeTeaser(TEASER, BRIDGE, body.replace(TEASER, "Một đoạn khác hẳn thay chỗ cao trào cũ."));
    const { ai } = fakeAi({ excerpt: other.slice(0, 180), bridge: BRIDGE });
    const result = await attachLifeTeaser(input(ai, staleWithOther));
    expect(splitLifeTeaser(result.content).teaser).toBe(other);
    expect(splitLifeTeaser(result.content).body).toBe(body);
    expect(stale).not.toBe(result.content);
    expect(result.content).not.toContain(TEASER);
  });
});

describe("attachLifeTeaser — cắt thân quá dài (LIFE_TEASER_PROMPT_MAX_CHARS)", () => {
  it("thân dài hơn giới hạn → chỉ gửi AI phần cuối (nửa sau, nơi cao trào)", async () => {
    const longBody = [`Bỗng có tiếng gõ cửa. ${"Đoạn đầu rất dài. ".repeat(LIFE_TEASER_PROMPT_MAX_CHARS / 10)}`, TEASER, ...filler(20, "cuối")].join("\n\n");
    const { ai, generateJson } = fakeAi(GOOD);
    await attachLifeTeaser(input(ai, longBody));
    const { prompt } = generateJson.mock.calls[0][0] as { prompt: string };
    expect(prompt.length).toBeLessThan(LIFE_TEASER_PROMPT_MAX_CHARS + 20000);
    expect(prompt).toContain(TEASER);
  });
});

describe("attachLifeTeaser — review minor", () => {
  it("câu nối AI có dòng trống → chuẩn hoá thành một dòng, không làm vỡ ranh giới teaser/nối/thân", async () => {
    const { ai } = fakeAi({ excerpt: TEASER.slice(0, 200), bridge: `Nhưng để hiểu vì sao tôi phải đứng ngoài cổng hôm ấy,\n\nphải kể lại từ cái đêm tôi về làm dâu nhà này.` });
    const result = await attachLifeTeaser(input(ai));
    const parts = splitLifeTeaser(result.content);
    expect(result.warning).toBeNull();
    expect(parts.bridge).not.toContain("\n");
    expect(parts.body).toBe(BODY);
  });

  it("C2 (thân) trượt thì đổi teaser không sửa được → chặn ngay, KHÔNG gọi AI, ghi lý do", async () => {
    const scene = Array.from({ length: 30 }, (_, i) => `Đoạn ${i} chỉ tả căn nhà cũ, mái ngói và cái sân gạch rêu phong.`);
    const { ai, generateJson } = fakeAi(GOOD);
    const result = await attachLifeTeaser(input(ai, [...scene, TEASER, ...scene].join("\n\n")));
    expect(generateJson).not.toHaveBeenCalled();
    expect(result.warning).toContain("[life.teaser_step_body_blocked]");
    expect(result.warning).toContain("[life.teaser_issue_body_event] 1300");
  });
});
