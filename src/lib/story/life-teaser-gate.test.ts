import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import type { Chapter, Series } from "@/db/schema";
import type { CrewRecorder } from "../../../pipeline/crew";
import type { RoutedTextProvider } from "@/lib/ai/types";
import { applyTeaserGate, onLifeBody, type GateOutcome } from "./life-teaser-gate";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { isRivalOpeningStyle } from "./life-rival-opening";
import { assembleLifeTeaser, splitLifeTeaser } from "./life-teaser";
import { readAloudBodyOpening } from "./life-read-aloud";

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

const SERIES = { genre: "Chuyện đời", channel: "chuyen-doi" } as unknown as Series;
const CHAPTER = {
  title: "Mẹ Chồng Đuổi Con Dâu Ra Khỏi Nhà Giữa Trưa Nắng",
  openingStyle: OpeningStyle.TRAILER,
  outline: "Người kể: con dâu, xưng tôi\nLời hứa: Mẹ chồng ném va li con dâu ra sân giữa trưa nắng.",
} as unknown as Chapter;

const TEASER_A =
  "“Cút ra khỏi nhà tôi ngay!” Mẹ chồng tôi quát lên, ném chiếc va li của tôi xuống sân. Cả xóm đứng nhìn, còn chồng tôi thì cúi mặt, không nói nổi một lời bênh vợ. Tôi đứng giữa trời nắng gắt, tay run bần bật, nhìn cánh cổng sắt khép lại sau lưng.";
const TEASER_B =
  "“Anh nói thật đi, đã bao lâu rồi?” Tôi hỏi, giọng run lên. Chồng tôi im lặng rất lâu, rồi đặt chiếc điện thoại xuống bàn, đẩy về phía tôi mà không dám nhìn thẳng. Mẹ chồng tôi đứng sau lưng anh, mặt tái đi, tay bấu chặt vào thành ghế bếp.";
const BRIDGE = "Nhưng để hiểu vì sao tôi phải đứng ngoài cổng hôm ấy, phải kể lại từ cái đêm tôi về làm dâu nhà này.";
const filler = (count: number, tag: string) => Array.from({ length: count }, (_, i) => `Đoạn ${tag} số ${i} kể thêm một chi tiết về căn nhà cũ.`);
const OPEN = "Tôi tên là Lan, 32 tuổi, lấy chồng được 10 năm. Bỗng có tiếng gõ cửa dồn dập vang lên giữa đêm khuya, tôi chạy ra mở cánh cửa gỗ của nhà chồng. “Ra khỏi nhà!”";
const SPOKEN_OPEN = OPEN.replace("Tôi tên là Lan", "Tôi là Lan");
const bodyWith = (...climax: string[]) => [OPEN, ...filler(20, "đầu"), ...climax, ...filler(20, "cuối")].join("\n\n");

const TRAILER = "“Ra khỏi nhà!” Ngay trước cửa mẹ đuổi Lan đi. Lan 32 tuổi, đã 10 năm làm dâu. " +
  "Cả xóm kéo sang đứng nhìn bà đẩy chiếc va li ra tới giữa sân. ".repeat(8) +
  "Vì sao hôm đó người phải ra đi lại là bà?";
const RADIO = { openingStyle: OpeningStyle.TRAILER, trailer: TRAILER, protagonist: "Lan", bridge: "Hôm nay Chuyện Đời Lắng Đọng xin gửi tới quý vị câu chuyện của Lan." };
const spokenRevision = (body: string) => ({
  trailer: RADIO.trailer,
  bridge: RADIO.bridge,
  bodyOpening: readAloudBodyOpening(body).replace(OPEN, SPOKEN_OPEN),
});
const marks = (content: string) => (content.match(/[\u2063\u2064]/g) ?? []).length;
const recorder = { start: async () => ({ done: async () => undefined, returned: async () => undefined, fail: async () => undefined }) } as unknown as CrewRecorder;
const gateOf = (content: string, openingGate: GateOutcome["openingGate"], ai: RoutedTextProvider) => ({ chapter: CHAPTER, s: SERIES, outcome: { content, openingGate, warning: null }, ai, recorder, ctx: {} });
const fakeAi = (...replies: object[]) => {
  const generateJson = vi.fn();
  for (const reply of replies) generateJson.mockResolvedValueOnce(reply);
  return { ai: { generateJson, generateText: vi.fn() } as unknown as RoutedTextProvider, generateJson };
};

describe("applyTeaserGate — review F1 (a): cổng chưa null thì không chạy bước teaser", () => {
  it.each([{ status: "pending", reason: null }, { status: "blocked", reason: "Script Doctor chấm 70/100" }] as const)("cổng %j → không gọi AI, content nguyên", async (gate) => {
    const { ai, generateJson } = fakeAi();
    const content = bodyWith(TEASER_A);
    const result = await applyTeaserGate(gateOf(content, gate, ai));
    expect(generateJson).not.toHaveBeenCalled();
    expect(result.content).toBe(content);
    expect(result.openingGate).toEqual(gate);
  });
});

describe("kịch bản reviewer: pending → chấm bù → Critic viết lại cao trào → không ra 2 teaser (F1 b)", () => {
  it("Critic sửa đoạn cao trào làm teaser cũ không còn trong thân → teaser cũ bị thay, ≤1 teaser + ≤1 nối", async () => {
    const original = assembleLifeTeaser(TEASER_A, BRIDGE, bodyWith(TEASER_A, TEASER_B));
    const rewritten = await onLifeBody({ life: true, content: original, work: async (body) => ({ content: body.replace(TEASER_A, "Mẹ chồng tôi nói gì đó rất khẽ rồi quay đi.") }) });
    expect(marks(rewritten.content)).toBe(2);
    const source = splitLifeTeaser(rewritten.content).body;
    const { ai, generateJson } = fakeAi(RADIO, spokenRevision(source));
    const result = await applyTeaserGate(gateOf(rewritten.content, null, ai));
    const parts = splitLifeTeaser(result.content);
    expect(generateJson).toHaveBeenCalledTimes(2);
    expect(generateJson.mock.calls[1][0]).toMatchObject({ job: "writer" });
    expect(result.openingGate).toBeNull();
    expect(parts.teaser).toBe(TRAILER);
    expect(marks(result.content)).toBe(2);
    expect(parts.body.startsWith(SPOKEN_OPEN)).toBe(true);
    expect(result.content).not.toContain(TEASER_A);
  });

  it("Critic không đụng teaser (thân đổi chỗ khác) → giữ teaser cũ, KHÔNG tốn lượt AI", async () => {
    const original = assembleLifeTeaser(TRAILER, RADIO.bridge, bodyWith(TEASER_A));
    const edited = await onLifeBody({ life: true, content: original, work: async (body) => ({ content: body.replace("căn nhà cũ.", "căn nhà cũ kỹ.") }) });
    const { ai, generateJson } = fakeAi();
    const result = await applyTeaserGate(gateOf(edited.content, null, ai));
    expect(generateJson).not.toHaveBeenCalled();
    expect(result.content).toBe(edited.content);
    expect(marks(result.content)).toBe(2);
  });

  it("chạy bước teaser nhiều lần liên tiếp vẫn đúng 1 teaser + 1 nối", async () => {
    let content = bodyWith(TEASER_A);
    for (let round = 0; round < 3; round++) {
      const source = splitLifeTeaser(content).body;
      const { ai, generateJson } = fakeAi(RADIO, spokenRevision(source));
      const result = await applyTeaserGate(gateOf(content, null, ai));
      expect(result.openingGate).toBeNull();
      expect(generateJson).toHaveBeenCalledTimes(round === 0 ? 2 : 0);
      expect(splitLifeTeaser(result.content).body.startsWith(SPOKEN_OPEN)).toBe(true);
      content = result.content;
    }
    expect(marks(content)).toBe(2);
  });
});

describe("LIFE-RIVAL-STYLE AC-3 cổng teaser theo kiểu mở đã lưu hay chưa", () => {
  const rivalBody = [`${OPEN} Mẹ chồng đuổi tôi ra khỏi nhà.`, ...filler(40, "thân")].join("\n\n");

  it("chương chưa lưu kiểu: giao kiểu theo số chương, không gọi AI, giữ nguyên thân", async () => {
    const { ai, generateJson } = fakeAi();
    const chapter = { ...CHAPTER, number: 38, openingStyle: null } as unknown as Chapter;
    const result = await applyTeaserGate({ ...gateOf(rivalBody, null, ai), chapter });
    expect(generateJson).not.toHaveBeenCalled();
    expect(result.content).toBe(rivalBody);
    expect(result.openingStyle).toBe(OpeningStyle.RIVAL_SHOCK_SUMMARY);
  });

  it("chương đã lưu kiểu đối thủ: giữ kiểu đã lưu dù số chương xoay ra kiểu khác", async () => {
    const { ai, generateJson } = fakeAi();
    const chapter = { ...CHAPTER, number: 38, openingStyle: OpeningStyle.RIVAL_REFLECTION } as unknown as Chapter;
    const result = await applyTeaserGate({ ...gateOf(rivalBody, null, ai), chapter });
    expect(generateJson).not.toHaveBeenCalled();
    expect(result.openingStyle).toBe(OpeningStyle.RIVAL_REFLECTION);
  });

  it.each([OpeningStyle.TRAILER, OpeningStyle.MID_SCENE, OpeningStyle.CLOCK])("chương cũ đã lưu %s không bị ép sang kiểu đối thủ", async style => {
    const body = bodyWith(TEASER_A);
    const reply = { openingStyle: style, trailer: TRAILER, protagonist: "Lan", bridge: "" };
    const trailerReplies = [RADIO, spokenRevision(body)];
    const replies = style === OpeningStyle.TRAILER ? trailerReplies : Array.from({ length: 8 }, () => reply);
    const { ai, generateJson } = fakeAi(...replies);
    const chapter = { ...CHAPTER, number: 38, openingStyle: style } as unknown as Chapter;
    const result = await applyTeaserGate({ ...gateOf(body, null, ai), chapter });
    expect(generateJson).toHaveBeenCalled();
    expect(isRivalOpeningStyle(result.openingStyle)).toBe(false);
  });
});
