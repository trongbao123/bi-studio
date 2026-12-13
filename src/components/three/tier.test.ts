import { describe, expect, it } from "vitest";
import {
  downgradeProfile,
  needsSceneRebuild,
  pickProfile,
  profileForTier,
  resolveScene,
  toRenderQuality,
  type DeviceSignals,
  type QualityProfile,
} from "./tier";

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

const C0: QualityProfile = { tier: "cinematic", dprCap: 2, fps: 60, postFx: true, particleDensity: 1, bloomScale: 0.5, actorDetail: 1 };
const C1: QualityProfile = { ...C0, particleDensity: 0.5 };
const C2: QualityProfile = { ...C1, bloomScale: 0.25 };
const C3: QualityProfile = { ...C2, actorDetail: 0.5 };
const H: QualityProfile = { ...C3, tier: "hero", dprCap: 1.5 };
const A: QualityProfile = { ...H, tier: "ambient", dprCap: 1, fps: 30, postFx: false, bloomScale: 0 };
const P: QualityProfile = { tier: "poster", dprCap: 1, fps: 0, postFx: false, particleDensity: 0, bloomScale: 0, actorDetail: 0 };
const LADDER = [C0, C1, C2, C3, H, A, P];

function ladderFromPick(): QualityProfile[] {
  const steps = [pick({ viewportWidth: 1920 })];
  for (let i = 0; i < LADDER.length - 1; i += 1) steps.push(downgradeProfile(steps[i]));
  return steps;
}

describe("pickProfile", () => {
  it("máy khỏe → đúng bậc C0", () => {
    expect(pick({ viewportWidth: 1920 })).toEqual(C0);
  });
  it.each([
    ["reduced motion", { reducedMotion: true }],
    ["không WebGL2", { webgl2: false }],
    ["saveData", { saveData: true }],
    ["deviceMemory 2", { deviceMemory: 2 }],
    ["deviceMemory 1", { deviceMemory: 1 }],
    ["NEXT_PUBLIC_AMBIENT=off", { ambientOff: true }],
  ] as const)("%s → poster", (_n, o) => {
    expect(pick(o)).toEqual(P);
  });
  it.each([
    ["pointer coarse", { coarsePointer: true }],
    ["viewport 767px", { viewportWidth: 767 }],
    ["4 nhân", { hardwareConcurrency: 4 }],
    ["điện thoại coarse 390px", { coarsePointer: true, viewportWidth: 390 }],
  ] as const)("%s → bậc A (30 fps)", (_n, o) => {
    expect(pick(o)).toEqual(A);
  });
  it("biên: 768px, 5 nhân, 4GB vẫn cinematic", () => {
    expect(pick({ viewportWidth: 768, hardwareConcurrency: 5, deviceMemory: 4 }).tier).toBe("cinematic");
  });
  it("thiếu deviceMemory/hardwareConcurrency (Safari/Firefox) không bị phạt", () => {
    expect(pick({ deviceMemory: undefined, hardwareConcurrency: undefined }).tier).toBe("cinematic");
  });
  it("reduced motion thắng cả máy yếu (vẫn poster, không ambient)", () => {
    expect(pick({ reducedMotion: true, coarsePointer: true }).tier).toBe("poster");
  });
});

describe("downgradeProfile", () => {
  it("đúng 7 bậc C0 → C1 → C2 → C3 → H → A → P", () => {
    expect(ladderFromPick()).toEqual(LADDER);
  });
  it("poster là đáy", () => {
    expect(downgradeProfile(P)).toEqual(P);
  });
  it("giữa hai bậc liền kề chỉ một nhóm núm giảm, theo thứ tự hạt → bloom → actor → dpr (trừ H→A, A→P)", () => {
    const steps = LADDER.slice(0, 5);
    const order = ["particleDensity", "bloomScale", "actorDetail", "dprCap"] as const;
    steps.slice(1).forEach((next, i) => {
      const prev = steps[i];
      const dropped = order.filter((k) => next[k] < prev[k]);
      expect(dropped).toEqual([order[i]]);
    });
  });
  it("postFx bật ở mọi bậc trước A", () => {
    expect(LADDER.slice(0, 5).every((p) => p.postFx)).toBe(true);
  });
});

describe("toRenderQuality", () => {
  it("C2 → núm render tương ứng", () => {
    expect(toRenderQuality(C2)).toEqual({ postFx: true, particleDensity: 0.5, bloomScale: 0.25, actorDetail: 1 });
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
  it("bậc chỉ đổi núm trong cinematic thì không dựng lại cảnh", () => {
    expect(needsSceneRebuild(C0, C1)).toBe(false);
    expect(needsSceneRebuild(C1, C2)).toBe(false);
  });
  it("đổi tier thì dựng lại cảnh", () => {
    expect(needsSceneRebuild(C3, H)).toBe(true);
    expect(needsSceneRebuild(H, A)).toBe(true);
  });
});

describe("profileForTier", () => {
  it("trả bậc cao nhất của tier: cinematic → C0, hero → H, ambient → A, poster → P", () => {
    expect(profileForTier("cinematic")).toEqual(C0);
    expect(profileForTier("hero")).toEqual(H);
    expect(profileForTier("ambient")).toEqual(A);
    expect(profileForTier("poster")).toEqual(P);
  });
});
