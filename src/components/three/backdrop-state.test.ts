import { describe, expect, it } from "vitest";
import { backdropView } from "./backdrop-state";
import type { Tier } from "./tier";

const NORMAL = { pathname: "/", reducedMotion: false, fellBack: false, tier: "cinematic" as Tier };
const TIEN_CANH_POSTER = "/realms/tien-canh.webp";

describe("backdropView", () => {
  it.each(["/", "/videos", "/videos/42", "/series", "/studio"])("%s + reducedMotion: không canvas, poster tien-canh (pha 1 không 404)", (pathname) => {
    expect(backdropView({ ...NORMAL, pathname, reducedMotion: true })).toEqual({ canvas: false, posterUrl: TIEN_CANH_POSTER });
  });

  it("fellBack: không canvas", () => {
    expect(backdropView({ ...NORMAL, fellBack: true }).canvas).toBe(false);
  });

  it("tier poster: không canvas", () => {
    expect(backdropView({ ...NORMAL, tier: "poster" }).canvas).toBe(false);
  });

  it("bình thường: có canvas", () => {
    expect(backdropView(NORMAL)).toEqual({ canvas: true, posterUrl: TIEN_CANH_POSTER });
  });
});
