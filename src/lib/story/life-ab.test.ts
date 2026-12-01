import { describe, expect, it } from "vitest";
import { lifeLengthVariant, lifeMinutes, lifeTargetWords } from "./life";

describe("thử độ dài chuyện đời 60'/90'", () => {
  it("truyện lẻ 90', chẵn 60'", () => {
    expect(lifeLengthVariant(7)).toBe(90);
    expect(lifeTargetWords(7)).toBe(17000);
    expect(lifeLengthVariant(8)).toBe(60);
    expect(lifeTargetWords(8)).toBe(11000);
  });
  it("số phút ước tính trong prompt khớp nhánh", () => {
    expect(lifeMinutes(17000)).toBe(95);
    expect(lifeMinutes(11000)).toBe(60);
  });
});
