import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { RIVAL_SAMPLE_WORD_TOTAL } from "./constants/life-rival.constant";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { RivalBodySample } from "./enums/RivalBodySample.enum";
import type { TimedReferenceCue } from "./life-reference";
import { lifeRivalBodySamples, lifeRivalSample } from "./life-rival-opening";
import { buildRivalSampleList, popSampleHistory, pushSampleHistory, type RivalSampleSource } from "./life-rival-samples";

beforeEach(() => installPromptPack(buildFixturePack()));
afterEach(() => installPromptPack(buildFixturePack()));

const HOUR_SECONDS = 3600;
const SENTENCE_WORDS = 20;

function sentence(token: string, index: number): string {
  const filler = Array.from({ length: SENTENCE_WORDS - 2 }, (_item, position) => `lời${position}`).join(" ");

  return `${token} ${filler} câu${index}.`;
}

/** Mỗi 10 giây một cue 1 câu; đủ cho 1 giờ để có thân truyện và CTA. */
function longCues(token: string, ctaAtSeconds: number): TimedReferenceCue[] {
  return Array.from({ length: 360 }, (_item, index) => {
    const text = index * 10 === ctaAtSeconds ? `Mời quý vị đăng ký kênh ${token}. ${sentence(token, index)}` : sentence(token, index);

    return { startSeconds: index * 10, endSeconds: index * 10 + 9, text };
  });
}

function source(id: string, views: number, openingStyle: OpeningStyle | null): RivalSampleSource {
  return { id, views, openingStyle, durationSeconds: HOUR_SECONDS, cues: longCues(`tok${id}`, 1200) };
}

const ALL_STYLES_SOURCES: RivalSampleSource[] = [
  source("a", 900, OpeningStyle.RIVAL_QUOTE), source("b", 500, OpeningStyle.RIVAL_QUOTE), source("c", 300, OpeningStyle.RIVAL_REFLECTION),
  source("d", 200, OpeningStyle.RIVAL_CHANNEL_QUESTION), source("e", 100, OpeningStyle.RIVAL_SHOCK_SUMMARY),
];

function words(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

describe("LIFE-RIVAL-FEED AC-3 chọn mẫu theo view và giới hạn từ", () => {
  it("mỗi kiểu mở lấy video view cao nhất thuộc kiểu đó; thân và CTA lấy video view cao nhất", () => {
    const { list, sourceIds } = buildRivalSampleList({ sources: ALL_STYLES_SOURCES, previous: null });

    expect(sourceIds).toEqual(["a", "d", "e", "c", "a", "a"]);
    expect(list[0]).toContain("toka");
    expect(list[1]).toContain("tokd");
    expect(list[2]).toContain("toke");
    expect(list[3]).toContain("tokc");
  });

  it("mẫu mở chỉ lấy ~75 giây đầu và cắt ở cuối câu", () => {
    const { list } = buildRivalSampleList({ sources: ALL_STYLES_SOURCES, previous: null });
    const opening = list[0];

    expect(opening.endsWith(".")).toBe(true);
    expect(opening).not.toContain("câu8.");
    expect(words(opening)).toBeLessThanOrEqual(180);
  });

  it("mẫu CTA bắt đầu ở đoạn mời giữa truyện, thân truyện không trống", () => {
    const { list } = buildRivalSampleList({ sources: ALL_STYLES_SOURCES, previous: null });

    expect(list[5]).toContain("đăng ký kênh");
    expect(words(list[4])).toBeGreaterThan(50);
    expect(list[4].endsWith(".")).toBe(true);
  });

  it("tổng không quá 1500 từ", () => {
    const { list } = buildRivalSampleList({ sources: ALL_STYLES_SOURCES, previous: null });
    const total = list.reduce((sum, item) => sum + words(item), 0);

    expect(total).toBeLessThanOrEqual(RIVAL_SAMPLE_WORD_TOTAL);
  });

  it("thiếu kiểu mở: giữ mẫu cũ; không có mẫu cũ thì từ chối ghi", () => {
    const sources = ALL_STYLES_SOURCES.filter(item => item.id !== "e");
    const previous = ["p0", "p1", "p2", "p3", "p4", "p5"];
    const kept = buildRivalSampleList({ sources, previous });

    expect(kept.list[2]).toBe("p2");
    expect(kept.sourceIds[2]).toBeNull();
    expect(() => buildRivalSampleList({ sources, previous: null })).toThrow(OpeningStyle.RIVAL_SHOCK_SUMMARY);
  });
});

describe("LIFE-RIVAL-FEED AC-4 ghi khoá đúng định dạng code đang đọc", () => {
  it("round-trip: danh sách đã dựng được lifeRivalSample đọc lại đúng từng vị trí", () => {
    const { list } = buildRivalSampleList({ sources: ALL_STYLES_SOURCES, previous: null });
    installPromptPack({ ...buildFixturePack(), [LifePromptKey.RivalSamples]: { list } });

    expect(lifeRivalSample(OpeningStyle.RIVAL_QUOTE)).toBe(list[0]);
    expect(lifeRivalSample(OpeningStyle.RIVAL_CHANNEL_QUESTION)).toBe(list[1]);
    expect(lifeRivalSample(OpeningStyle.RIVAL_SHOCK_SUMMARY)).toBe(list[2]);
    expect(lifeRivalSample(OpeningStyle.RIVAL_REFLECTION)).toBe(list[3]);
    expect(lifeRivalSample(RivalBodySample.BODY)).toBe(list[4]);
    expect(lifeRivalBodySamples()).toBe(`${list[4]}\n\n${list[5]}`);
  });
});

describe("LIFE-RIVAL-FEED AC-5 lịch sử và hoàn tác", () => {
  it("giữ tối đa 3 bản mới nhất, bản mới đứng đầu", () => {
    let history: ReturnType<typeof pushSampleHistory> = [];
    for (const label of ["v1", "v2", "v3", "v4"]) {
      history = pushSampleHistory(history, { savedAt: label, list: [label] });
    }

    expect(history.map(item => item.savedAt)).toEqual(["v4", "v3", "v2"]);
  });

  it("hoàn tác trả bản gần nhất và bỏ nó khỏi lịch sử; rỗng thì null", () => {
    const history = pushSampleHistory(pushSampleHistory([], { savedAt: "v1", list: ["a"] }), { savedAt: "v2", list: ["b"] });
    const undone = popSampleHistory(history);

    expect(undone?.restored).toEqual(["b"]);
    expect(undone?.remaining.map(item => item.savedAt)).toEqual(["v1"]);
    expect(popSampleHistory([])).toBeNull();
  });
});
