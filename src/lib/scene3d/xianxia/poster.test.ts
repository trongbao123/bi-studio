import { describe, expect, it } from "vitest";
import { POSTER_MAX_BYTES, POSTER_QUALITY_STEPS, POSTER_SIZE, posterUrl } from "./poster";

describe("posterUrl", () => {
  it("cõi chưa dựng dùng poster tien-canh", () => {
    expect(posterUrl("day-bien")).toBe("/realms/tien-canh.webp");
  });

  it("cõi đã dựng dùng poster của chính nó", () => {
    expect(posterUrl("tien-canh")).toBe("/realms/tien-canh.webp");
  });
});

describe("hằng poster", () => {
  it("khớp ngân sách đã chốt", () => {
    expect(POSTER_SIZE).toEqual({ width: 1600, height: 900 });
    expect(POSTER_MAX_BYTES).toBe(150_000);
    expect(POSTER_QUALITY_STEPS).toEqual([78, 70, 62, 55]);
  });
});
