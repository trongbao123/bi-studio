import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { RivalBodySample } from "./enums/RivalBodySample.enum";
import { lifeNarratorFirstPerson } from "./life-teaser";
import { rivalOpeningEvidenceIssues, isRivalOpeningStyle, lifeOpeningStyleFor, lifeRivalOpeningBlock, lifeRivalSample, RIVAL_OPENING_STYLES } from "./life-rival-opening";

beforeEach(() => installPromptPack(buildFixturePack()));
afterEach(() => installPromptPack(buildFixturePack()));

describe("LIFE-RIVAL-STYLE AC-2 xoay bốn kiểu mở", () => {
  it("hai chương liền nhau không bao giờ cùng kiểu", () => {
    for (let number = 1; number < 200; number++) {
      expect(lifeOpeningStyleFor(number)).not.toBe(lifeOpeningStyleFor(number + 1));
    }
  });

  it("bốn chương liền nhau dùng đủ bốn kiểu mới", () => {
    const styles = [37, 38, 39, 40].map(lifeOpeningStyleFor);
    expect(new Set(styles).size).toBe(RIVAL_OPENING_STYLES.length);
    expect(styles.every(isRivalOpeningStyle)).toBe(true);
  });

  it("số không hợp lệ vẫn trả một kiểu hợp lệ", () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, -3, 7.9]) {
      expect(isRivalOpeningStyle(lifeOpeningStyleFor(value))).toBe(true);
    }
  });

  it("kiểu cũ không thuộc nhóm đối thủ", () => {
    expect(isRivalOpeningStyle(OpeningStyle.TRAILER)).toBe(false);
    expect(isRivalOpeningStyle(null)).toBe(false);
  });
});

describe("LIFE-RIVAL-STYLE AC-7 mẫu đối thủ ở một khoá", () => {
  it("đọc đúng mẫu theo kiểu từ khoá life.rival_samples", () => {
    expect(lifeRivalSample(OpeningStyle.RIVAL_REFLECTION)).toBe("[life.rival_samples#4]");
    expect(lifeRivalSample(OpeningStyle.RIVAL_QUOTE)).toBe("[life.rival_samples#1]");
    expect(lifeRivalSample(RivalBodySample.BODY_CTA)).toBe("[life.rival_samples#6]");
  });

  it("ghi đè khoá là đổi được mẫu, không đụng prompt khác", () => {
    installPromptPack({ ...buildFixturePack(), "life.rival_samples": { list: ["mẫu mới"] } });
    expect(lifeRivalSample(OpeningStyle.RIVAL_QUOTE)).toBe("mẫu mới");
  });

  it("thiếu mẫu cho kiểu được giao thì báo lỗi rõ", () => {
    installPromptPack({ ...buildFixturePack(), "life.rival_samples": { list: ["mẫu mới"] } });
    expect(() => lifeRivalSample(OpeningStyle.RIVAL_REFLECTION)).toThrow(/RIVAL_REFLECTION/);
  });

  it("kiểu chào kênh cần câu hỏi hướng tới khán giả, không chỉ có một chữ quý hay câu hỏi của nhân vật", () => {
    const issue = (text: string) => rivalOpeningEvidenceIssues(OpeningStyle.RIVAL_CHANNEL_QUESTION, text);
    expect(issue("Quý cô bác nghĩ sao, nên nhịn hay dạy lại một bài học?")).toEqual([]);
    expect(issue("Anh Quý hỏi: ai đó có ở nhà không? Trân quý từng bữa cơm, bà đáp.")).not.toEqual([]);
    expect(issue("Anh chị em trong nhà ngồi im. Bà hỏi: sao con không nói?")).not.toEqual([]);
  });

  it("thiếu luật mở cho kiểu được giao thì báo lỗi nêu tên kiểu", () => {
    installPromptPack({ ...buildFixturePack(), "life.rival_opening_rules": { list: ["chỉ một luật"] } });
    expect(() => lifeRivalOpeningBlock(38)).toThrow(/RIVAL_SHOCK_SUMMARY/);
  });

  it("AC-4 dàn ý ngôi thứ ba không bị coi là ngôi tôi", () => {
    expect(lifeNarratorFirstPerson("- Người kể: ngôi thứ ba về bà Lân")).toBe(false);
  });

  it("khối mở của chương gồm luật và mẫu đúng kiểu được giao", () => {
    const style = lifeOpeningStyleFor(37);
    const block = lifeRivalOpeningBlock(37);
    expect(block).toContain("[life.rival_opening_block]");
    expect(block).toContain(lifeRivalSample(style));
  });
});
