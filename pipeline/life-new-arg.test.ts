import { describe, expect, it } from "vitest";
import { parseLifeNewCount } from "./life-new-arg";

describe("parseLifeNewCount", () => {
  it("đọc số truyện cần viết, mặc định 1", () => {
    expect(parseLifeNewCount("lifenew:2")).toBe(2);
    expect(parseLifeNewCount("lifenew")).toBe(1);
  });

  it("chặn số ngoài 1–5 để không đốt lượt AI", () => {
    expect(() => parseLifeNewCount("lifenew:0")).toThrow();
    expect(() => parseLifeNewCount("lifenew:9")).toThrow();
    expect(() => parseLifeNewCount("lifenew:abc")).toThrow();
  });
});
