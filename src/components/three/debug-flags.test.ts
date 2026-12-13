import { describe, expect, it } from "vitest";
import { formatHud, parseBackdropDebug, busyFlag, readDrawStats, type HudStats } from "./debug-flags";
import { rendererOptions } from "./renderer-options";

const HUD_BASE: Omit<HudStats, "draw"> = { fps: 59.8, avgMs: 16.7, tier: "cinematic", gpu: "NVIDIA GeForce RTX 4060", dpr: 2 };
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
    const stats: HudStats = { ...HUD_BASE, draw: null };
    expect(formatHud(stats)).toBe("cinematic · 59.8 fps · 16.7 ms · DPR 2 · NVIDIA GeForce RTX 4060");
  });

  it("có draw: nối lệnh vẽ, nghìn tam giác và g/t/p", () => {
    const draw = { calls: 120, triangles: 250_000, geometries: 210, textures: 34, programs: 58 };
    const line = formatHud({ ...HUD_BASE, draw });
    expect(line).toContain("120 lệnh vẽ");
    expect(line).toContain("250 nghìn tam giác");
    expect(line).toContain("g/t/p 210/34/58");
    expect(line.startsWith("cinematic · 59.8 fps · 16.7 ms · DPR 2 · NVIDIA GeForce RTX 4060 · ")).toBe(true);
  });

  it("draw null: giữ chuỗi pha 1 y nguyên", () => {
    expect(formatHud({ ...HUD_BASE, draw: null })).toBe("cinematic · 59.8 fps · 16.7 ms · DPR 2 · NVIDIA GeForce RTX 4060");
  });
});

describe("readDrawStats", () => {
  it("đọc đúng năm số từ renderer.info", () => {
    const info = { render: { calls: 120, triangles: 250_000 }, memory: { geometries: 210, textures: 34 }, programs: new Array(58) };
    expect(readDrawStats(info)).toEqual({ calls: 120, triangles: 250_000, geometries: 210, textures: 34, programs: 58 });
  });

  it("programs null tính là 0", () => {
    const info = { render: { calls: 1, triangles: 2 }, memory: { geometries: 3, textures: 4 }, programs: null };
    expect(readDrawStats(info).programs).toBe(0);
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

describe("busyFlag", () => {
  it("world đang bay hoặc biên dịch là 1, rảnh là 0", () => {
    expect(busyFlag(true)).toBe("1");
    expect(busyFlag(false)).toBe("0");
  });
});
