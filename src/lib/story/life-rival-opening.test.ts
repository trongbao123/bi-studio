import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { RivalBodySample } from "./enums/RivalBodySample.enum";
import { lifeNarratorFirstPerson } from "./life-teaser";
import { rivalOpeningEvidenceIssues, isRivalOpeningStyle, lifeOpeningStyleFor, lifeRivalOpeningBlock, lifeRivalSample, RIVAL_OPENING_STYLES, sceneOpeningOf, storedOpeningStyle } from "./life-rival-opening";

beforeEach(() => installPromptPack(buildFixturePack()));
afterEach(() => installPromptPack(buildFixturePack()));

describe("LIFE-RIVAL-STYLE AC-2 xoay bốn kiểu mở", () => {
  it("hai chương liền nhau không bao giờ cùng kiểu", () => {
    for (let number = 1; number < 200; number++) {
      expect(lifeOpeningStyleFor(number)).not.toBe(lifeOpeningStyleFor(number + 1));
    }
  });

  it("sáu chương liền nhau dùng đủ bốn kiểu, kiểu suy ngẫm chỉ 1 trong 6", () => {
    const styles = [1, 2, 3, 4, 5, 6].map(lifeOpeningStyleFor);
    expect(new Set(styles).size).toBe(RIVAL_OPENING_STYLES.length);
    expect(styles.filter((style) => style === OpeningStyle.RIVAL_REFLECTION)).toHaveLength(1);
    expect(styles.every(isRivalOpeningStyle)).toBe(true);
  });

  it("chương 38 và 39 không còn rơi vào kiểu suy ngẫm", () => {
    expect(lifeOpeningStyleFor(38)).not.toBe(OpeningStyle.RIVAL_REFLECTION);
    expect(lifeOpeningStyleFor(39)).not.toBe(OpeningStyle.RIVAL_REFLECTION);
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

  it("thiếu khai cách mở cho kiểu được giao thì báo lỗi nêu tên kiểu", () => {
    expect(() => sceneOpeningOf(OpeningStyle.TRAILER)).toThrow(/TRAILER/);
  });

  it.each([1, 2, 3, 4, 5, 6])("chương %i có khai cách mở và được dặn không chép tiêu đề", number => {
    const block = lifeRivalOpeningBlock(number, "Tên");

    expect(block).not.toContain("undefined");
    expect(block).toMatch(/không lặp lại quá 4 chữ liền nhau[^.]*tiêu đề/u);
  });

  it("AC-4 dàn ý ngôi thứ ba không bị coi là ngôi tôi", () => {
    expect(lifeNarratorFirstPerson("- Người kể: ngôi thứ ba về bà Lân")).toBe(false);
  });

  it("khối mở của chương theo kiểu được giao, không lấy luật và mẫu mở của kho", () => {
    const style = lifeOpeningStyleFor(37);
    const block = lifeRivalOpeningBlock(37, "Tên");
    expect(block).toContain("YÊU CẦU MỞ ĐẦU");
    expect(block).not.toContain(lifeRivalSample(style));
  });
});

describe("LIFE-STORY-NAME khối mở đầu mang tên truyện, không mang tiêu đề", () => {
  it("khối mở đầu nhận storyName ở kiểu có câu mời nghe", () => {
    expect(lifeRivalOpeningBlock(41, "Tuổi già, giữ tiền phòng thân")).toContain("Tuổi già, giữ tiền phòng thân");
  });

  it("kiểu lưu: ưu tiên kiểu cổng trả, rồi kiểu đã lưu, rồi kiểu giao theo số chương (cổng chặn vẫn lưu kiểu đã giao)", () => {
    const blocked = { openingStyle: null, number: 41 };
    expect(storedOpeningStyle(null, blocked)).toBe(OpeningStyle.RIVAL_REFLECTION);
    expect(storedOpeningStyle(undefined, blocked)).toBe(OpeningStyle.RIVAL_REFLECTION);
    expect(storedOpeningStyle(null, { openingStyle: OpeningStyle.TRAILER, number: 41 })).toBe(OpeningStyle.TRAILER);
    expect(storedOpeningStyle(OpeningStyle.RIVAL_QUOTE, blocked)).toBe(OpeningStyle.RIVAL_QUOTE);
  });
});
