import type { RouteScene } from "./route-scene";

/** Mức chất lượng của thiết bị: hero (đầy đủ) > ambient (nền nhẹ) > poster (CSS tĩnh, không WebGL). */
export type Tier = "hero" | "ambient" | "poster";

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

export interface QualityProfile {
  tier: Tier;
  /** Trần devicePixelRatio. */
  dprCap: number;
  /** Trần khung hình/giây (>= 60 = theo tần số quét). */
  fps: number;
}

const MIN_MEMORY_GB = 2;
const MOBILE_WIDTH = 768;
const LOW_CORES = 4;

const POSTER: QualityProfile = { tier: "poster", dprCap: 1, fps: 0 };
const HERO: QualityProfile = { tier: "hero", dprCap: 1.5, fps: 60 };
const AMBIENT: QualityProfile = { tier: "ambient", dprCap: 1, fps: 30 };
const AMBIENT_LOW_END: QualityProfile = { tier: "ambient", dprCap: 1, fps: 24 };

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
  return isLowEnd(s) ? AMBIENT_LOW_END : HERO;
}

/** Hạ một bậc khi governor thấy frame chậm: hero → ambient → poster. */
export function downgradeProfile(p: QualityProfile): QualityProfile {
  if (p.tier === "hero") return AMBIENT;
  return POSTER;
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
