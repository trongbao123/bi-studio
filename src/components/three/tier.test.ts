import { describe, expect, it } from "vitest";
import { downgradeProfile, needsSceneRebuild, pickProfile, resolveScene, type DeviceSignals } from "./tier";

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
  it("máy khỏe → cinematic, DPR 2, hậu kỳ bật, detail đủ", () => {
    expect(pick({ viewportWidth: 1920 })).toEqual({ tier: "cinematic", dprCap: 2, fps: 60, postFx: true, detail: 1 });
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
    expect(pick(o)).toEqual({ tier: "ambient", dprCap: 1, fps: 24, postFx: false, detail: 1 });
  });
  it("biên: 768px, 5 nhân, 4GB vẫn cinematic", () => {
    expect(pick({ viewportWidth: 768, hardwareConcurrency: 5, deviceMemory: 4 }).tier).toBe("cinematic");
  });
  it("thiếu deviceMemory/hardwareConcurrency (Safari/Firefox) không bị phạt", () => {
    expect(pick({ deviceMemory: undefined, hardwareConcurrency: undefined }).tier).toBe("cinematic");
  });
  it("điện thoại (coarse, 390px) → ambient không hậu kỳ", () => {
    const phone = pick({ coarsePointer: true, viewportWidth: 390 });
    expect(phone.tier).toBe("ambient");
    expect(phone.postFx).toBe(false);
  });
  it("reduced motion thắng cả máy yếu (vẫn poster, không ambient)", () => {
    expect(pick({ reducedMotion: true, coarsePointer: true }).tier).toBe("poster");
  });
});

describe("downgradeProfile", () => {
  it("đúng 6 bậc: cinematic 1 → 0.6 → 0.35 → hero → ambient → poster, DPR chỉ giảm ở bậc hero", () => {
    const steps = [pick({ viewportWidth: 1920 })];
    for (let i = 0; i < 5; i += 1) steps.push(downgradeProfile(steps[i]));
    expect(steps).toEqual([
      { tier: "cinematic", dprCap: 2, fps: 60, postFx: true, detail: 1 },
      { tier: "cinematic", dprCap: 2, fps: 60, postFx: true, detail: 0.6 },
      { tier: "cinematic", dprCap: 2, fps: 60, postFx: true, detail: 0.35 },
      { tier: "hero", dprCap: 1.5, fps: 60, postFx: false, detail: 1 },
      { tier: "ambient", dprCap: 1, fps: 30, postFx: false, detail: 1 },
      { tier: "poster", dprCap: 1, fps: 0, postFx: false, detail: 1 },
    ]);
  });
  it("poster là đáy", () => {
    const poster = pick({ reducedMotion: true });
    expect(downgradeProfile(poster)).toEqual(poster);
  });
});

describe("resolveScene", () => {
  it("tier cinematic giữ nguyên cảnh route như hero", () => {
    expect(resolveScene("hero", "cinematic")).toBe("hero");
    expect(resolveScene("off", "cinematic")).toBe("off");
  });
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

describe("needsSceneRebuild", () => {
  it("bậc chỉ đổi detail trong cinematic thì không dựng lại cảnh", () => {
    const full = pick({ viewportWidth: 1920 });
    const medium = downgradeProfile(full);
    expect(needsSceneRebuild(full, medium)).toBe(false);
    expect(needsSceneRebuild(medium, downgradeProfile(medium))).toBe(false);
  });
  it("đổi tier thì dựng lại cảnh", () => {
    const low = downgradeProfile(downgradeProfile(pick({ viewportWidth: 1920 })));
    const hero = downgradeProfile(low);
    expect(needsSceneRebuild(low, hero)).toBe(true);
    expect(needsSceneRebuild(hero, downgradeProfile(hero))).toBe(true);
  });
});
