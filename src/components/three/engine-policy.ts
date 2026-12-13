import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import type { BackdropDebug } from "./debug-flags";
import { createFrameGate, type FrameGate } from "./frame-clock";
import { createGovernor, type Governor } from "./governor";
import { rendererOptions } from "./renderer-options";
import { downgradeProfile, profileForTier, toRenderQuality, type QualityProfile, type Tier } from "./tier";

/** Việc engine phải làm sau tick: hạ bậc chất lượng tại chỗ (không dựng lại cảnh) hoặc rơi về poster. */
export type PolicyEffect =
  | { kind: "none" }
  | { kind: "requality"; profile: QualityProfile; quality: RenderQuality; dprCap: number }
  | { kind: "poster" };

export type TickDecision = { render: boolean; effect: PolicyEffect };

export type EnginePolicy = {
  /** Quyết định cho một khung rAF; `busy` = world đang dựng/compile/bay nên không được hạ bậc. */
  tick(nowMs: number, busy: boolean): TickDecision;
  profile(): QualityProfile;
  /** Tab hiện lại hoặc hết cuộn: bỏ cửa sổ đo và nhịp cũ. */
  resume(): void;
};

export type EnginePolicyOptions = {
  initial: QualityProfile;
  debug: BackdropDebug;
  governor?: Governor;
  gateFactory?: (fps: number) => FrameGate;
};

export type StartupPlan = {
  profile: QualityProfile;
  renderer: ReturnType<typeof rendererOptions>;
  quality: RenderQuality;
  dprCap: number;
};

const NO_EFFECT: PolicyEffect = { kind: "none" };
const POSTER_EFFECT: PolicyEffect = { kind: "poster" };
const RENDER_DECISION: TickDecision = { render: true, effect: NO_EFFECT };
const SKIP_DECISION: TickDecision = { render: false, effect: NO_EFFECT };
const POSTER_DECISION: TickDecision = { render: false, effect: POSTER_EFFECT };

const LOWER_TIER: Record<Tier, Tier> = {
  cinematic: "hero",
  hero: "ambient",
  ambient: "poster",
  poster: "poster",
};

function isPoster(profile: QualityProfile): boolean {
  return profile.tier === "poster";
}

/** Profile ban đầu: poster (reduced-motion, thiết bị yếu) thắng cờ ép bậc; còn lại cờ ép bậc thắng profile chọn theo thiết bị. */
function resolveInitial(initial: QualityProfile, debug: BackdropDebug): QualityProfile {
  if (isPoster(initial) || debug.forceTier === null) return initial;
  return profileForTier(debug.forceTier);
}

/** Bậc kế tiếp; profile ngoài thang bậc (ép tier) hạ theo tier thay vì rơi thẳng xuống poster. */
function nextProfile(current: QualityProfile): QualityProfile {
  const stepped = downgradeProfile(current);
  return isPoster(stepped) ? profileForTier(LOWER_TIER[current.tier]) : stepped;
}

function requalityEffect(profile: QualityProfile): PolicyEffect {
  return { kind: "requality", profile, quality: toRenderQuality(profile), dprCap: profile.dprCap };
}

/** Chính sách tick thuần: nhịp, governor và gate đều tiêm vào được, không chạm GPU/DOM. */
export function createEnginePolicy(opts: EnginePolicyOptions): EnginePolicy {
  const governor = opts.governor ?? createGovernor();
  const gateFactory = opts.gateFactory ?? createFrameGate;
  const locked = !opts.debug.governor || opts.debug.forceTier !== null;
  let current = resolveInitial(opts.initial, opts.debug);
  let gate: FrameGate | null = isPoster(current) ? null : gateFactory(current.fps);

  const downgrade = (): TickDecision => {
    const next = nextProfile(current);
    if (next.fps !== current.fps && !isPoster(next)) gate = gateFactory(next.fps);
    current = next;
    governor.reset();
    if (isPoster(next)) {
      gate = null;
      return POSTER_DECISION;
    }
    return { render: false, effect: requalityEffect(next) };
  };

  return {
    tick(nowMs, busy) {
      if (gate === null) return SKIP_DECISION;
      if (busy) governor.reset();
      else if (!locked && governor.sample(nowMs)) return downgrade();
      return gate.shouldRender(nowMs) ? RENDER_DECISION : SKIP_DECISION;
    },
    profile: () => current,
    resume() {
      governor.reset();
      gate?.reset();
    },
  };
}

/** Mọi thứ lúc dựng engine lấy từ profile của policy (đã áp forceTier), không lấy thẳng từ `pickProfile`. */
export function startupPlan(policy: EnginePolicy): StartupPlan {
  const profile = policy.profile();
  return { profile, renderer: rendererOptions(profile.tier), quality: toRenderQuality(profile), dprCap: profile.dprCap };
}
