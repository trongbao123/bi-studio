import { describe, expect, it } from "vitest";
import { defaultTargetWords } from "./default-words";

describe("AC-6 số từ mặc định theo kênh", () => {
  it.each([["chuyen-doi", 17000], ["lich-su", 7000], ["kenh-la", 17000], ["", 17000]])("%s -> %i", (channel, words) => {
    expect(defaultTargetWords(channel)).toBe(words);
  });
});
