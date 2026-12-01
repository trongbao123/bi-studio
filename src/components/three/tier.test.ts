import { describe, expect, it } from "vitest";
import { downgradeProfile, pickProfile, resolveScene, type DeviceSignals } from "./tier";

const DESKTOP: DeviceSignals = {
  reducedMotion: false,
  webgl2: true,
  saveData: false,
  deviceMemory: 8,
  coarsePointer: false,
  viewportWidth: 1440,
  hardwareConcurrency: 8,
  ambientOff: false,
};
const pick = (o: Partial<DeviceSignals> = {}) => pickProfile({ ...DESKTOP, ...o });

describe("pickProfile", () => {
  it("máy khỏe → hero, DPR 1.5", () => {
    expect(pick()).toEqual({ tier: "hero", dprCap: 1.5, fps: 60 });
  });
  it.each([
    ["reduced motion", { reducedMotion: true }],
    ["không WebGL2", { webgl2: false }],
    ["saveData", { saveData: true }],
    ["deviceMemory 2", { deviceMemory: 2 }],
    ["deviceMemory 1", { deviceMemory: 1 }],
    ["NEXT_PUBLIC_AMBIENT=off", { ambientOff: true }],
  ] as const)("%s → poster", (_n, o) => {
    expect(pick(o).tier).toBe("poster");
  });
  it.each([
    ["pointer coarse", { coarsePointer: true }],
    ["viewport 767px", { viewportWidth: 767 }],
    ["4 nhân", { hardwareConcurrency: 4 }],
  ] as const)("%s → ambient DPR1 24fps", (_n, o) => {
    expect(pick(o)).toEqual({ tier: "ambient", dprCap: 1, fps: 24 });
  });
  it("biên: 768px, 5 nhân, 4GB vẫn hero", () => {
    expect(pick({ viewportWidth: 768, hardwareConcurrency: 5, deviceMemory: 4 }).tier).toBe("hero");
  });
  it("thiếu deviceMemory/hardwareConcurrency (Safari/Firefox) không bị phạt", () => {
    expect(pick({ deviceMemory: undefined, hardwareConcurrency: undefined }).tier).toBe("hero");
  });
  it("reduced motion thắng cả máy yếu (vẫn poster, không ambient)", () => {
    expect(pick({ reducedMotion: true, coarsePointer: true }).tier).toBe("poster");
  });
});

describe("downgradeProfile", () => {
  it("hero → ambient → poster → poster", () => {
    const a = downgradeProfile(pick());
    expect(a).toEqual({ tier: "ambient", dprCap: 1, fps: 30 });
    expect(downgradeProfile(a).tier).toBe("poster");
    expect(downgradeProfile(downgradeProfile(a)).tier).toBe("poster");
  });
});

describe("resolveScene", () => {
  it("tier hero giữ nguyên cảnh route", () => {
    expect(resolveScene("hero", "hero")).toBe("hero");
    expect(resolveScene("hero-lite", "hero")).toBe("hero-lite");
  });
  it("tier ambient ép hero về ambient, off vẫn off", () => {
    expect(resolveScene("hero", "ambient")).toBe("ambient");
    expect(resolveScene("hero-lite", "ambient")).toBe("ambient");
    expect(resolveScene("off", "ambient")).toBe("off");
  });
  it("poster thắng tất cả", () => {
    expect(resolveScene("hero", "poster")).toBe("poster");
    expect(resolveScene("off", "poster")).toBe("poster");
  });
});
