import { describe, expect, it } from "vitest";
import { backdropView, effectiveRealmChoice } from "./backdrop-state";
import type { Tier } from "./tier";

const NORMAL = { pathname: "/", reducedMotion: false, fellBack: false, tier: "cinematic" as Tier, override: null };
const TIEN_CANH_POSTER = "/realms/tien-canh.webp";
const DAY_BIEN_POSTER = "/realms/day-bien.webp";
const THU_CAC_POSTER = "/realms/thu-cac.webp";
const BIEN_MAY_POSTER = "/realms/bien-may.webp";
const TRAN_PHAP_POSTER = "/realms/tran-phap.webp";
const DUNG_NHAM_POSTER = "/realms/dung-nham.webp";

describe("backdropView", () => {
  it.each(["/", "/login"])("%s + reducedMotion: không canvas, poster tien-canh", (pathname) => {
    expect(backdropView({ ...NORMAL, pathname, reducedMotion: true })).toEqual({ canvas: false, posterUrl: TIEN_CANH_POSTER });
  });

  it.each(["/series", "/series/1", "/chapters/10108", "/lich-su"])("%s + reducedMotion: không canvas, poster thu-cac", (pathname) => {
    expect(backdropView({ ...NORMAL, pathname, reducedMotion: true })).toEqual({ canvas: false, posterUrl: THU_CAC_POSTER });
  });

  it.each(["/videos", "/videos/42"])("%s + reducedMotion: không canvas, poster day-bien", (pathname) => {
    expect(backdropView({ ...NORMAL, pathname, reducedMotion: true })).toEqual({ canvas: false, posterUrl: DAY_BIEN_POSTER });
  });

  it("/studio/analytics + reducedMotion: không canvas, poster bien-may", () => {
    expect(backdropView({ ...NORMAL, pathname: "/studio/analytics", reducedMotion: true })).toEqual({ canvas: false, posterUrl: BIEN_MAY_POSTER });
  });

  it.each(["/studio", "/settings", "/usage", "/trends", "/route-la-hoac"])("%s + reducedMotion: không canvas, poster tran-phap", (pathname) => {
    expect(backdropView({ ...NORMAL, pathname, reducedMotion: true })).toEqual({ canvas: false, posterUrl: TRAN_PHAP_POSTER });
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
  it("không override thì theo route: /videos/42 là day-bien đứng yên", () => {
    expect(effectiveRealmChoice("/videos/42", null)).toEqual({ realm: "day-bien", still: true });
  });

  it("có override thì cõi override và không đứng yên", () => {
    expect(effectiveRealmChoice("/videos/42", "dung-nham")).toEqual({ realm: "dung-nham", still: false });
  });
});
