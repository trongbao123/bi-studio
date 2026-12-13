import { describe, expect, it } from "vitest";
import { createEnginePolicy, startupPlan, type EnginePolicy, type PolicyEffect } from "./engine-policy";
import { profileForTier, toRenderQuality, type QualityProfile } from "./tier";
import type { BackdropDebug } from "./debug-flags";

const C0 = profileForTier("cinematic");
const H = profileForTier("hero");
const A = profileForTier("ambient");
const P = profileForTier("poster");
const C1: QualityProfile = { ...C0, particleDensity: 0.5 };
const FREE: BackdropDebug = { hud: false, governor: true, forceTier: null };
const SLOW_MS = 30;
const SMOOTH_60_MS = 1000 / 60;
const SECOND_MS = 1000;

type Run = { effects: { atMs: number; effect: PolicyEffect }[]; renders: number; endMs: number };

function drive(policy: EnginePolicy, startMs: number, durationMs: number, stepMs: number, busy = false): Run {
  const run: Run = { effects: [], renders: 0, endMs: startMs };
  for (let t = startMs; t < startMs + durationMs; t += stepMs) {
    const decision = policy.tick(t, busy);
    if (decision.render) run.renders += 1;
    if (decision.effect.kind !== "none") run.effects.push({ atMs: t, effect: decision.effect });
    run.endMs = t + stepMs;
  }
  return run;
}

describe("createEnginePolicy — hạ bậc", () => {
  it("(a) bận thì không hạ; hết bận 2 s chậm → đúng một requality C1", () => {
    const policy = createEnginePolicy({ initial: C0, debug: FREE });
    const busyRun = drive(policy, 0, 3 * SECOND_MS, SLOW_MS, true);
    expect(busyRun.effects).toEqual([]);
    const after = drive(policy, busyRun.endMs, 2.1 * SECOND_MS, SLOW_MS);
    expect(after.effects).toHaveLength(1);
    const effect = after.effects[0].effect;
    expect(effect).toEqual({ kind: "requality", profile: C1, quality: toRenderQuality(C1), dprCap: 2 });
  });

  it("(a) hết bận ngay sau một cửa sổ chậm không hạ oan", () => {
    const policy = createEnginePolicy({ initial: C0, debug: FREE });
    const slow = drive(policy, 0, 1.9 * SECOND_MS, SLOW_MS);
    expect(slow.effects).toEqual([]);
    const busy = drive(policy, slow.endMs, 0.5 * SECOND_MS, SLOW_MS, true);
    const fast = drive(policy, busy.endMs, 1.5 * SECOND_MS, SMOOTH_60_MS);
    expect([...busy.effects, ...fast.effects]).toEqual([]);
  });

  it("(b) nhịp chậm kéo dài: C1, C2, C3, H, A rồi poster; cách nhau ≥ 2 s; H→A tắt postFx, DPR 1", () => {
    const policy = createEnginePolicy({ initial: C0, debug: FREE });
    const run = drive(policy, 0, 20 * SECOND_MS, SLOW_MS);
    expect(run.effects).toHaveLength(6);
    const kinds = run.effects.map((e) => e.effect.kind);
    expect(kinds).toEqual(["requality", "requality", "requality", "requality", "requality", "poster"]);
    run.effects.slice(1).forEach((e, i) => expect(e.atMs - run.effects[i].atMs).toBeGreaterThanOrEqual(2000));
    const toAmbient = run.effects[4].effect;
    expect(toAmbient).toMatchObject({ kind: "requality", profile: A, dprCap: 1 });
    expect(toAmbient.kind === "requality" && toAmbient.quality.postFx).toBe(false);
    expect(policy.profile()).toEqual(P);
  });

  it("hạ bậc không bao giờ đòi dựng lại cảnh: mọi effect chỉ none/requality/poster", () => {
    const policy = createEnginePolicy({ initial: C0, debug: FREE });
    const run = drive(policy, 0, 20 * SECOND_MS, SLOW_MS);
    expect(run.effects.every((e) => ["requality", "poster"].includes(e.effect.kind))).toBe(true);
  });

  it("khung vừa hạ bậc trả render:false", () => {
    const policy = createEnginePolicy({ initial: C0, debug: FREE });
    for (let t = 0; t < 2.1 * SECOND_MS; t += SLOW_MS) {
      const decision = policy.tick(t, false);
      if (decision.effect.kind !== "none") expect(decision.render).toBe(false);
    }
  });

  it("profile ngoài thang bậc hạ theo tier chứ không rơi thẳng xuống poster", () => {
    const offLadder: QualityProfile = { ...C0, particleDensity: 0.7 };
    const policy = createEnginePolicy({ initial: offLadder, debug: FREE });
    const run = drive(policy, 0, 2.1 * SECOND_MS, SLOW_MS);
    expect(run.effects).toHaveLength(1);
    expect(run.effects[0].effect).toMatchObject({ kind: "requality", profile: H });
  });

  it("poster là đáy: không còn effect và không vẽ", () => {
    const policy = createEnginePolicy({ initial: P, debug: FREE });
    const run = drive(policy, 0, 5 * SECOND_MS, SLOW_MS);
    expect(run.effects).toEqual([]);
    expect(run.renders).toBe(0);
  });
});

describe("createEnginePolicy — cổng fps", () => {
  it("(c) ở A, 1 s nhịp 60 Hz → 29–31 lần vẽ", () => {
    const policy = createEnginePolicy({ initial: A, debug: FREE });
    const run = drive(policy, 0, SECOND_MS, SMOOTH_60_MS);
    expect(run.renders).toBeGreaterThanOrEqual(29);
    expect(run.renders).toBeLessThanOrEqual(31);
  });

  it("(c) ở C0, 1 s nhịp 144 Hz → 58–62 lần vẽ", () => {
    const policy = createEnginePolicy({ initial: C0, debug: FREE });
    const run = drive(policy, 0, SECOND_MS, SECOND_MS / 144);
    expect(run.renders).toBeGreaterThanOrEqual(58);
    expect(run.renders).toBeLessThanOrEqual(62);
  });

  it("H→A dựng lại gate với fps mới (60 → 30)", () => {
    const requested: number[] = [];
    const policy = createEnginePolicy({
      initial: H,
      debug: FREE,
      gateFactory: (fps) => {
        requested.push(fps);
        return { shouldRender: () => true, reset: () => undefined };
      },
    });
    drive(policy, 0, 2.1 * SECOND_MS, SLOW_MS);
    expect(requested).toEqual([60, 30]);
  });
});

describe("createEnginePolicy — khoá bậc", () => {
  it("(d) forceTier hero → profile H, nhịp chậm 10 s không effect", () => {
    const policy = createEnginePolicy({ initial: C0, debug: { ...FREE, forceTier: "hero", governor: false } });
    expect(policy.profile()).toEqual(H);
    expect(drive(policy, 0, 10 * SECOND_MS, SLOW_MS).effects).toEqual([]);
  });

  it("(d) governor:false từ C0 → không effect", () => {
    const policy = createEnginePolicy({ initial: C0, debug: { ...FREE, governor: false } });
    expect(drive(policy, 0, 10 * SECOND_MS, SLOW_MS).effects).toEqual([]);
  });
});

describe("createEnginePolicy — resume", () => {
  it("(e) resume() giữa cửa sổ chậm → cửa sổ tính lại từ đầu", () => {
    const policy = createEnginePolicy({ initial: C0, debug: FREE });
    const first = drive(policy, 0, 1.5 * SECOND_MS, SLOW_MS);
    policy.resume();
    const second = drive(policy, first.endMs, 1.5 * SECOND_MS, SLOW_MS);
    expect([...first.effects, ...second.effects]).toEqual([]);
    const third = drive(policy, second.endMs, 1.5 * SECOND_MS, SLOW_MS);
    expect(third.effects).toHaveLength(1);
  });
});

describe("startupPlan", () => {
  it("(g) forceTier hero → H, quality theo H, dprCap 1.5, GPU rời", () => {
    const plan = startupPlan(createEnginePolicy({ initial: C0, debug: { ...FREE, forceTier: "hero", governor: false } }));
    expect(plan.profile).toEqual(H);
    expect(plan.quality).toEqual(toRenderQuality(H));
    expect(plan.dprCap).toBe(1.5);
    expect(plan.renderer.powerPreference).toBe("high-performance");
  });

  it("(g) forceTier ambient → low-power, postFx tắt", () => {
    const plan = startupPlan(createEnginePolicy({ initial: C0, debug: { ...FREE, forceTier: "ambient", governor: false } }));
    expect(plan.renderer.powerPreference).toBe("low-power");
    expect(plan.quality.postFx).toBe(false);
  });

  it("(g) không cờ → C0", () => {
    const plan = startupPlan(createEnginePolicy({ initial: C0, debug: FREE }));
    expect(plan.profile).toEqual(C0);
    expect(plan.dprCap).toBe(2);
  });

  it("poster (reduced-motion…) thắng ?quality=…", () => {
    const policy = createEnginePolicy({ initial: P, debug: { ...FREE, forceTier: "cinematic", governor: false } });
    expect(startupPlan(policy).profile).toEqual(P);
  });
});
