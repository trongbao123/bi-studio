import { describe, expect, it } from "vitest";
import { FILM_READY_REALMS, type RealmId } from "./realm";
import { POSTER_MAX_BYTES, POSTER_QUALITY_STEPS, POSTER_SHOT_SEC, POSTER_SIZE, posterUrl } from "./poster";

describe("posterUrl", () => {
  it("cõi chưa bật dùng poster tien-canh", () => {
    expect(posterUrl("la" as RealmId)).toBe("/realms/tien-canh.webp");
  });

  it("cõi đã bật dùng poster của chính nó", () => {
    expect(posterUrl("tien-canh")).toBe("/realms/tien-canh.webp");
    expect(posterUrl("day-bien")).toBe("/realms/day-bien.webp");
    expect(posterUrl("thu-cac")).toBe("/realms/thu-cac.webp");
    expect(posterUrl("bien-may")).toBe("/realms/bien-may.webp");
    expect(posterUrl("tran-phap")).toBe("/realms/tran-phap.webp");
    expect(posterUrl("dung-nham")).toBe("/realms/dung-nham.webp");
  });
});

describe("hằng poster", () => {
  it("khớp ngân sách đã chốt", () => {
    expect(POSTER_SIZE).toEqual({ width: 1600, height: 900 });
    expect(POSTER_MAX_BYTES).toBe(150_000);
    expect(POSTER_QUALITY_STEPS).toEqual([78, 70, 62, 55]);
  });
});

const MAX_SHOT_SEC = 600;

describe("POSTER_SHOT_SEC", () => {
  it("mọi cõi quay phim được có giây chụp hợp lệ trong trần chụp 600 giây", () => {
    for (const realm of FILM_READY_REALMS) {
      expect(POSTER_SHOT_SEC[realm]).toBeGreaterThanOrEqual(0);
      expect(POSTER_SHOT_SEC[realm]).toBeLessThanOrEqual(MAX_SHOT_SEC);
    }
  });
});
