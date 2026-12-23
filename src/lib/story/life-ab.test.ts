import { describe, expect, it } from "vitest";
import { LIFE_LEGACY_TARGET_WORDS, LIFE_PART_WORDS, LIFE_TARGET_WORDS, lifeLengthVariant, lifeMinutes, lifeRewriteTargetWords } from "./life";
import { maxContinues } from "./prompts";

describe("độ dài chuyện đời", () => {
  it("mọi truyện cùng một biến thể, kể cả số lẻ", () => {
    expect(lifeLengthVariant(7)).toBe(60);
    expect(lifeLengthVariant(8)).toBe(60);
  });
  it("số phút ước tính trong prompt khớp nhánh", () => {
    expect(lifeMinutes(17000)).toBe(95);
    expect(lifeMinutes(11000)).toBe(60);
  });
});

describe("OPENING-RULE AC-5 viết lại giữ lớp độ dài", () => {
  it.each([[24000, LIFE_LEGACY_TARGET_WORDS], [17500, LIFE_TARGET_WORDS], [0, LIFE_TARGET_WORDS]])("bản đã viết %i từ → %i", (written, target) => {
    expect(lifeRewriteTargetWords(written)).toBe(target);
  });
});

describe("OPENING-RULE AC-5 độ dài truyện mới 17.000 từ", () => {
  it("mục tiêu mới 17.000, truyện cũ 25.000", () => {
    expect(LIFE_TARGET_WORDS).toBe(17000);
    expect(LIFE_LEGACY_TARGET_WORDS).toBe(25000);
  });

  it.each([LIFE_TARGET_WORDS, LIFE_LEGACY_TARGET_WORDS])("maxContinues đủ lượt phủ %i từ ở ~2.750 từ/lượt", target => {
    const turnsNeeded = Math.ceil(target / LIFE_PART_WORDS);
    expect(maxContinues(target)).toBeGreaterThanOrEqual(turnsNeeded);
  });
});
