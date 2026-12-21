import { describe, expect, it } from "vitest";
import { backdropView, effectiveRealmChoice } from "./backdrop-state";
import type { Tier } from "./tier";

const NORMAL = { pathname: "/login", reducedMotion: false, fellBack: false, tier: "cinematic" as Tier, override: null };
const TIEN_CANH_POSTER = "/realms/tien-canh.webp";
const DUNG_NHAM_POSTER = "/realms/dung-nham.webp";

describe("backdropView", () => {
  it.each(["/login"])("%s + reducedMotion: không canvas, poster tien-canh", (pathname) => {
    expect(backdropView({ ...NORMAL, pathname, reducedMotion: true })).toEqual({ canvas: false, posterUrl: TIEN_CANH_POSTER });
  });

  it.each(["/videos", "/videos/42", "/series", "/series/1", "/chapters/10108", "/lich-su", "/studio", "/studio/analytics", "/settings", "/usage", "/trends", "/route-la-hoac"])(
    "AC-1: %s không có nền: không canvas, không poster",
    (pathname) => {
      expect(backdropView({ ...NORMAL, pathname })).toEqual({ canvas: false, posterUrl: null });
    },
  );

  it("AC-1: trang làm việc + reducedMotion vẫn không poster", () => {
    expect(backdropView({ ...NORMAL, pathname: "/videos", reducedMotion: true })).toEqual({ canvas: false, posterUrl: null });
  });

  it("override dung-nham + reducedMotion: không canvas, poster dung-nham dù route là /", () => {
    expect(backdropView({ ...NORMAL, reducedMotion: true, override: "dung-nham" })).toEqual({ canvas: false, posterUrl: DUNG_NHAM_POSTER });
  });

  it("override dung-nham, chuyển động bình thường: vẫn dựng canvas, poster dung-nham nằm dưới", () => {
    expect(backdropView({ ...NORMAL, override: "dung-nham" })).toEqual({ canvas: true, posterUrl: DUNG_NHAM_POSTER });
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

describe("effectiveRealmChoice", () => {
  it("không override thì theo route: /login là tien-canh", () => {
    expect(effectiveRealmChoice("/login", null)).toEqual({ realm: "tien-canh", still: false });
  });

  it("AC-1: không override, trang làm việc không có cõi", () => {
    expect(effectiveRealmChoice("/videos/42", null)).toBeNull();
  });

  it("AC-1: override thắng trang làm việc", () => {
    expect(backdropView({ ...NORMAL, pathname: "/videos", override: "dung-nham" })).toEqual({ canvas: true, posterUrl: DUNG_NHAM_POSTER });
  });

  it("có override thì cõi override và không đứng yên", () => {
    expect(effectiveRealmChoice("/videos/42", "dung-nham")).toEqual({ realm: "dung-nham", still: false });
  });
});
