import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import type { RouteScene } from "./route-scene";

/** Mức chất lượng của thiết bị: cinematic (hậu kỳ đầy đủ) > hero > ambient (nền nhẹ) > poster (CSS tĩnh, không WebGL). */
export type Tier = "cinematic" | "hero" | "ambient" | "poster";

/** Tín hiệu thiết bị đã đọc sẵn — tách khỏi `window` để `pickProfile` thuần và test được. */
export interface DeviceSignals {
  reducedMotion: boolean;
  webgl2: boolean;
  saveData: boolean;
  deviceMemory: number | undefined;
  coarsePointer: boolean;
  viewportWidth: number;
  hardwareConcurrency: number | undefined;
  /** NEXT_PUBLIC_AMBIENT=off */
  ambientOff: boolean;
}

/**
 * Một bậc chất lượng. Bảng 7 bậc, mỗi bước hạ chỉ giảm một nhóm núm theo thứ tự
 * hạt → bloomScale → actorDetail → dprCap (H→A tắt postFx cùng fps/dpr, A→P về 0):
 *
 * | bậc | tier      | dprCap | fps | postFx | particleDensity | bloomScale | actorDetail |
 * | C0  | cinematic | 2      | 60  | true   | 1               | 0.5        | 1           |
 * | C1  | cinematic | 2      | 60  | true   | 0.5             | 0.5        | 1           |
 * | C2  | cinematic | 2      | 60  | true   | 0.5             | 0.25       | 1           |
 * | C3  | cinematic | 2      | 60  | true   | 0.5             | 0.25       | 0.5         |
 * | H   | hero      | 1.5    | 60  | true   | 0.5             | 0.25       | 0.5         |
 * | A   | ambient   | 1      | 30  | false  | 0.5             | 0          | 0.5         |
 * | P   | poster    | 1      | 0   | false  | 0               | 0          | 0           |
 */
export interface QualityProfile extends RenderQuality {
  tier: Tier;
  /** Trần devicePixelRatio. */
  dprCap: number;
  /** Trần khung hình/giây (>= 60 = theo tần số quét). */
  fps: number;
}

const MIN_MEMORY_GB = 2;
const MOBILE_WIDTH = 768;
const LOW_CORES = 4;

const CINEMATIC: QualityProfile = {
  tier: "cinematic",
  dprCap: 2,
  fps: 60,
  postFx: true,
  particleDensity: 1,
  bloomScale: 0.5,
  actorDetail: 1,
};
const CINEMATIC_HALF_PARTICLES: QualityProfile = { ...CINEMATIC, particleDensity: 0.5 };
const CINEMATIC_SMALL_BLOOM: QualityProfile = { ...CINEMATIC_HALF_PARTICLES, bloomScale: 0.25 };
const CINEMATIC_HALF_ACTOR: QualityProfile = { ...CINEMATIC_SMALL_BLOOM, actorDetail: 0.5 };
const HERO: QualityProfile = { ...CINEMATIC_HALF_ACTOR, tier: "hero", dprCap: 1.5 };
const AMBIENT: QualityProfile = { ...HERO, tier: "ambient", dprCap: 1, fps: 30, postFx: false, bloomScale: 0 };
const POSTER: QualityProfile = {
  tier: "poster",
  dprCap: 1,
  fps: 0,
  postFx: false,
  particleDensity: 0,
  bloomScale: 0,
  actorDetail: 0,
};

const LADDER: readonly QualityProfile[] = [
  CINEMATIC,
  CINEMATIC_HALF_PARTICLES,
  CINEMATIC_SMALL_BLOOM,
  CINEMATIC_HALF_ACTOR,
  HERO,
  AMBIENT,
  POSTER,
];

const TOP_PROFILE_BY_TIER: Record<Tier, QualityProfile> = {
  cinematic: CINEMATIC,
  hero: HERO,
  ambient: AMBIENT,
  poster: POSTER,
};

/** Bậc cao nhất của một tier (cinematic → C0, hero → H, ambient → A, poster → P). */
export function profileForTier(tier: Tier): QualityProfile {
  return TOP_PROFILE_BY_TIER[tier];
}

function sameProfile(a: QualityProfile, b: QualityProfile): boolean {
  return (
    a.tier === b.tier &&
    a.dprCap === b.dprCap &&
    a.fps === b.fps &&
    a.postFx === b.postFx &&
    a.particleDensity === b.particleDensity &&
    a.bloomScale === b.bloomScale &&
    a.actorDetail === b.actorDetail
  );
}

/** Núm render mà lib scene3d hiểu được, bỏ phần thuộc thiết bị (tier, dpr, fps). */
export function toRenderQuality(p: QualityProfile): RenderQuality {
  return { postFx: p.postFx, particleDensity: p.particleDensity, bloomScale: p.bloomScale, actorDetail: p.actorDetail };
}

function mustUsePoster(s: DeviceSignals): boolean {
  if (s.ambientOff || s.reducedMotion || !s.webgl2 || s.saveData) return true;
  return s.deviceMemory !== undefined && s.deviceMemory <= MIN_MEMORY_GB;
}

function isLowEnd(s: DeviceSignals): boolean {
  if (s.coarsePointer || s.viewportWidth < MOBILE_WIDTH) return true;
  return s.hardwareConcurrency !== undefined && s.hardwareConcurrency <= LOW_CORES;
}

/** Chọn profile ban đầu. `poster` nghĩa là KHÔNG tải chunk three. */
export function pickProfile(s: DeviceSignals): QualityProfile {
  if (mustUsePoster(s)) return POSTER;
  return isLowEnd(s) ? AMBIENT : CINEMATIC;
}

/** Hạ một bậc khi governor thấy frame chậm, theo bảng 7 bậc ở `QualityProfile`; poster là đáy. */
export function downgradeProfile(p: QualityProfile): QualityProfile {
  const index = LADDER.findIndex((step) => sameProfile(step, p));
  if (index < 0) return POSTER;
  return LADDER[Math.min(index + 1, LADDER.length - 1)];
}

/** Cảnh chỉ cần dựng lại khi tier đổi; bậc chỉ đổi núm chất lượng thì giữ nguyên cảnh đang chạy. */
export function needsSceneRebuild(before: QualityProfile, after: QualityProfile): boolean {
  return before.tier !== after.tier;
}

export type ResolvedScene = RouteScene | "poster";

/** Ghép cảnh theo route với tier: tier ambient ép mọi cảnh hero về ambient; poster thắng tất cả. */
export function resolveScene(kind: RouteScene, tier: Tier): ResolvedScene {
  if (tier === "poster") return "poster";
  if (kind === "off") return "off";
  if (tier === "ambient") return "ambient";
  return kind;
}

function hasWebGL2(): boolean {
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

interface NavigatorHints {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
}

/** Đọc tín hiệu thật từ trình duyệt (chỉ gọi phía client). */
export function readDeviceSignals(ambientOff: boolean): DeviceSignals {
  const nav = navigator as Navigator & NavigatorHints;
  return {
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    webgl2: hasWebGL2(),
    saveData: nav.connection?.saveData ?? false,
    deviceMemory: nav.deviceMemory,
    coarsePointer: matchMedia("(pointer: coarse)").matches,
    viewportWidth: window.innerWidth,
    hardwareConcurrency: nav.hardwareConcurrency,
    ambientOff,
  };
}
