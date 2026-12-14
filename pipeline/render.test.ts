import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../tests/fixtures/prompt-pack";

/** Lexicon teaser giả cho test: đủ để dò xung đột, bước ngoặt và câu nối của đoạn mẫu, không phải bộ từ thật. */
const TEASER_TEST_LEXICON = {
  [LifePromptKey.TeaserConflictTerms]: { list: ["quát", "cút ra", "ném"] },
  [LifePromptKey.TeaserTurnTerms]: { list: ["bỗng"] },
  [LifePromptKey.BridgeTimeTerms]: { list: ["hôm ấy", "cái đêm"] },
  [LifePromptKey.BridgeCauseTerms]: { list: ["để hiểu vì sao", "kể lại từ"] },
  [LifePromptKey.BridgeStopWords]: { list: ["và", "của"] },
};

// Nạp render.ts (nặng) có lúc quá 5 giây khi chạy cả bộ song song (cùng cách tts-engines.test.ts đang làm).
describe("narrateScript — không nhấn nhá theo cảm xúc (LIFE-VOICE-CLEAN AC-1/AC-2, chủ kênh 6/12/2026)", { timeout: 30_000 }, () => {
  it("turnPauseFilter: chỉ apad theo khoảng lặng TURN_GAP, không atempo/asetrate theo cảm xúc", async () => {
    const { turnPauseFilter } = await import("./render");
    expect(turnPauseFilter(0.3)).toBe("apad=pad_dur=0.3");
    expect(turnPauseFilter(1.2)).toBe("apad=pad_dur=1.2");
    expect(turnPauseFilter(0.3)).not.toMatch(/atempo|asetrate/);
  });
});

describe("tiêu đề video chuyện đời bị khoá theo chapters.title (LIFE-OPENING-PROMISE AC-6)", { timeout: 30_000 }, () => {
  const options = ["Mẹ Chồng Đuổi Con Dâu Giữa Trưa Nắng", "Phương Án AI Khác Được Chấm Cao Hơn", "Phương Án AI Thứ Ba"];

  it("vidIQ chấm phương án khác cao hơn vẫn giữ title = chapters.title, chỉ ghi seo.titleOptions", async () => {
    const { chooseVideoTitle } = await import("./life-opening-render");
    const choice = chooseVideoTitle({ life: true, aiTitle: options[1], chapterTitle: options[0], options, scores: [60, 95, 70], keywords: ["chuyện đời"] });
    expect(choice.title).toBe(options[0]);
    expect(choice.seo).toEqual({ titleScore: 60, titleOptions: options.map((title, i) => ({ title, score: [60, 95, 70][i] })), keywords: ["chuyện đời"] });
  });

  it("không có điểm vidIQ → title = chapters.title, không có seo.titleOptions", async () => {
    const { chooseVideoTitle } = await import("./life-opening-render");
    const choice = chooseVideoTitle({ life: true, aiTitle: options[1], chapterTitle: options[0], options, scores: null, keywords: [] });
    expect(choice).toEqual({ title: options[0], seo: undefined });
  });

  it("kênh khác (tu tiên/lịch sử) vẫn chọn tiêu đề điểm cao nhất như cũ", async () => {
    const { chooseVideoTitle } = await import("./life-opening-render");
    const choice = chooseVideoTitle({ life: false, aiTitle: options[0], chapterTitle: "Chương", options, scores: [60, 95, 70], keywords: [] });
    expect(choice.title).toBe(options[1]);
    expect(choice.seo?.titleScore).toBe(95);
  });
});

describe("mở đầu video có teaser không chạy directLifeOpening (LIFE-OPENING-PROMISE AC-8)", { timeout: 30_000 }, () => {
  const TEASER = "“Cút ra khỏi nhà tôi ngay!” Mẹ chồng tôi quát lên, ném chiếc va li của tôi xuống sân. Cả xóm đứng nhìn, còn chồng tôi thì cúi mặt, không nói nổi một lời bênh vợ. Tôi đứng giữa trời nắng gắt, tay run bần bật, nhìn cánh cổng sắt khép lại sau lưng.";
  const BRIDGE = "Nhưng để hiểu vì sao tôi phải đứng ngoài cổng hôm ấy, phải kể lại từ cái đêm tôi về làm dâu nhà này.";
  const BODY = ["Bỗng có tiếng gõ cửa dồn dập giữa đêm khuya.", ...Array.from({ length: 20 }, (_, i) => `Đoạn ${i} kể thêm chi tiết về căn nhà.`), TEASER, "Đoạn cuối."].join("\n\n");
  const script = { narrator: { gender: "female" as const, age: 58 }, characters: [], turns: [{ speaker: "narrator", style: "", text: BODY }] };

  beforeEach(() => installPromptPack({ ...buildFixturePack(), ...TEASER_TEST_LEXICON }));
  afterEach(() => installPromptPack(buildFixturePack()));

  it("content có teaser → không chọn câu thoại, không đảo thứ tự kịch bản", async () => {
    const { directedOpeningFor } = await import("./life-opening-render");
    const choose = vi.fn();
    const opening = await directedOpeningFor({ content: `${TEASER}\n\n${BRIDGE}\n\n${BODY}`, sourceScript: script as never, longText: BODY, choose });
    expect(opening).toBeNull();
    expect(choose).not.toHaveBeenCalled();
  });

  it("không có sourceScript (kênh khác) → null", async () => {
    const { directedOpeningFor } = await import("./life-opening-render");
    expect(await directedOpeningFor({ content: BODY, sourceScript: null, longText: BODY, choose: vi.fn() })).toBeNull();
  });

  it("lifeHookSeconds đo theo teaser + câu nối trên cue thật", async () => {
    const { measureTeaserLeadSeconds } = await import("./life-opening-render");
    const cues = [{ start: 0, end: 18, text: TEASER }, { start: 18, end: 26.5, text: BRIDGE }, { start: 26.5, end: 30, text: "Bỗng có tiếng gõ cửa." }];
    const warn = vi.fn();
    expect(measureTeaserLeadSeconds({ lead: `${TEASER}\n\n${BRIDGE}`, cues, warn })).toBe(26.5);
    expect(warn).not.toHaveBeenCalled();
  });

  it("teaser + nối dài ~49 giây → nhạc mở theo đúng độ dài, KHÔNG cắt ở 30 giây", async () => {
    const { measureTeaserLeadSeconds } = await import("./life-opening-render");
    const cues = [{ start: 0, end: 32, text: TEASER }, { start: 32, end: 49, text: BRIDGE }];
    expect(measureTeaserLeadSeconds({ lead: `${TEASER}\n\n${BRIDGE}`, cues, warn: vi.fn() })).toBe(49);
  });

  it("cue gộp câu nối với đầu thân (cue thật) → ước theo tỉ lệ ký tự thay vì ra 0", async () => {
    const { measureTeaserLeadSeconds } = await import("./life-opening-render");
    const straddle = `${BRIDGE} Bỗng có tiếng gõ cửa dồn dập giữa đêm khuya.`;
    const cues = [{ start: 0, end: 30, text: TEASER }, { start: 30, end: 60, text: straddle }];
    const seconds = measureTeaserLeadSeconds({ lead: `${TEASER}\n\n${BRIDGE}`, cues, warn: vi.fn() });
    expect(seconds).toBeGreaterThan(30);
    expect(seconds).toBeLessThan(60);
  });

  it("đo lỗi (cue không khớp) → 0 + cảnh báo, không ném, render không fail", async () => {
    const { measureTeaserLeadSeconds } = await import("./life-opening-render");
    const warn = vi.fn();
    expect(measureTeaserLeadSeconds({ lead: `${TEASER}\n\n${BRIDGE}`, cues: [{ start: 0, end: 9, text: "Một cue hoàn toàn khác." }], warn })).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
