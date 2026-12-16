import { describe, expect, it } from "vitest";
import { LIFE_PART_WORDS, lifeLengthVariant, lifeMinutes, lifeTargetWords } from "./life";
import { maxContinues } from "./prompts";

describe("độ dài chuyện đời", () => {
  it("mọi truyện cùng một biến thể, kể cả số lẻ", () => {
    expect(lifeLengthVariant(7)).toBe(60);
    expect(lifeTargetWords(7)).toBe(25000);
    expect(lifeLengthVariant(8)).toBe(60);
    expect(lifeTargetWords(8)).toBe(25000);
  });
  it("số phút ước tính trong prompt khớp nhánh", () => {
    expect(lifeMinutes(17000)).toBe(95);
    expect(lifeMinutes(11000)).toBe(60);
  });
});

describe("LIFE-RIVAL-STYLE AC-6 độ dài 25.000 từ", () => {
  it("mọi truyện 25.000 từ", () => {
    expect(lifeTargetWords(7)).toBe(25000);
    expect(lifeTargetWords(8)).toBe(25000);
  });

  it("maxContinues đủ lượt: lượt đầu + phần tiếp phủ 25.000 từ ở ~2.750 từ/lượt", () => {
    const turnsNeeded = Math.ceil(25000 / LIFE_PART_WORDS);
    expect(maxContinues(25000)).toBeGreaterThanOrEqual(turnsNeeded);
  });
});
