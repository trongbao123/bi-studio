import { describe, expect, it } from "vitest";
import { formatHud, parseBackdropDebug, type HudStats } from "./debug-flags";
import { rendererOptions } from "./renderer-options";

const DEFAULTS = { hud: false, governor: true, forceTier: null };

describe("parseBackdropDebug", () => {
  it("không cờ: mặc định", () => {
    expect(parseBackdropDebug("")).toEqual(DEFAULTS);
  });

  it("?fps=1 bật HUD", () => {
    expect(parseBackdropDebug("?fps=1")).toEqual({ ...DEFAULTS, hud: true });
  });

  it("?quality=cinematic ép tier và tắt governor", () => {
    expect(parseBackdropDebug("?fps=1&quality=cinematic")).toEqual({ hud: true, governor: false, forceTier: "cinematic" });
  });

  it.each(["hero", "ambient"])("?quality=%s hợp lệ", (tier) => {
    expect(parseBackdropDebug(`?quality=${tier}`)).toMatchObject({ governor: false, forceTier: tier });
  });

  it("?governor=off tắt governor", () => {
    expect(parseBackdropDebug("?governor=off")).toEqual({ ...DEFAULTS, governor: false });
  });

  it("giá trị lạ bị bỏ qua", () => {
    expect(parseBackdropDebug("?quality=foo&fps=2&governor=on")).toEqual(DEFAULTS);
  });
});

describe("formatHud", () => {
  it("ra đúng chuỗi mẫu", () => {
    const stats: HudStats = { fps: 59.8, avgMs: 16.7, tier: "cinematic", gpu: "NVIDIA GeForce RTX 4060", dpr: 2 };
    expect(formatHud(stats)).toBe("cinematic · 59.8 fps · 16.7 ms · DPR 2 · NVIDIA GeForce RTX 4060");
  });
});

describe("rendererOptions", () => {
  it.each(["cinematic", "hero"] as const)("%s dùng high-performance", (tier) => {
    expect(rendererOptions(tier)).toEqual({ antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
  });

  it("ambient dùng low-power, alpha luôn false", () => {
    expect(rendererOptions("ambient")).toMatchObject({ powerPreference: "low-power", alpha: false });
  });
});
