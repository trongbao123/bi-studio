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

export interface QualityProfile {
  tier: Tier;
  /** Trần devicePixelRatio. */
  dprCap: number;
  /** Trần khung hình/giây (>= 60 = theo tần số quét). */
  fps: number;
  /** Bật chuỗi hậu kỳ (bloom, grade...). */
  postFx: boolean;
  /** Mật độ chi tiết 1 | 0.6 | 0.35: hạt + độ phân giải bloom; ở 0.35 giảm cả đốt rồng/chi tiết phụ. DPR không đổi theo detail. */
  detail: number;
}

const MIN_MEMORY_GB = 2;
const MOBILE_WIDTH = 768;
const LOW_CORES = 4;

const FULL_DETAIL = 1;
const MEDIUM_DETAIL = 0.6;
const LOW_DETAIL = 0.35;

const POSTER: QualityProfile = { tier: "poster", dprCap: 1, fps: 0, postFx: false, detail: FULL_DETAIL };
const CINEMATIC: QualityProfile = { tier: "cinematic", dprCap: 2, fps: 60, postFx: true, detail: FULL_DETAIL };
const CINEMATIC_MEDIUM: QualityProfile = { ...CINEMATIC, detail: MEDIUM_DETAIL };
const CINEMATIC_LOW: QualityProfile = { ...CINEMATIC, detail: LOW_DETAIL };
const HERO: QualityProfile = { tier: "hero", dprCap: 1.5, fps: 60, postFx: false, detail: FULL_DETAIL };
const AMBIENT: QualityProfile = { tier: "ambient", dprCap: 1, fps: 30, postFx: false, detail: FULL_DETAIL };
const AMBIENT_LOW_END: QualityProfile = { ...AMBIENT, fps: 24 };

/** Bậc hạ kế tiếp của từng tier; hạ trong cinematic đi qua detail trước khi bỏ hậu kỳ. */
function nextLowerProfile(p: QualityProfile): QualityProfile {
  if (p.tier === "cinematic" && p.detail > MEDIUM_DETAIL) return CINEMATIC_MEDIUM;
  if (p.tier === "cinematic" && p.detail > LOW_DETAIL) return CINEMATIC_LOW;
  if (p.tier === "cinematic") return HERO;
  if (p.tier === "hero") return AMBIENT;
  return POSTER;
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
  return isLowEnd(s) ? AMBIENT_LOW_END : CINEMATIC;
}

/** Hạ một bậc khi governor thấy frame chậm: cinematic (detail 1 → 0.6 → 0.35) → hero → ambient → poster. */
export function downgradeProfile(p: QualityProfile): QualityProfile {
  return nextLowerProfile(p);
}

/** Cảnh chỉ cần dựng lại khi tier đổi; bậc chỉ đổi detail thì giữ nguyên cảnh đang chạy. */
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
