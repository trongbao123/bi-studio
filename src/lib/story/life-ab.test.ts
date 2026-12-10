import { describe, expect, it } from "vitest";
import { lifeLengthVariant, lifeMinutes, lifeTargetWords } from "./life";

describe("độ dài chuyện đời (chốt 60')", () => {
  it("mọi truyện ~60', kể cả số lẻ", () => {
    expect(lifeLengthVariant(7)).toBe(60);
    expect(lifeTargetWords(7)).toBe(11000);
    expect(lifeLengthVariant(8)).toBe(60);
    expect(lifeTargetWords(8)).toBe(11000);
  });
  it("số phút ước tính trong prompt khớp nhánh", () => {
    expect(lifeMinutes(17000)).toBe(95);
    expect(lifeMinutes(11000)).toBe(60);
  });
});
