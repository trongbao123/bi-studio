import { Color } from "three";

export const PAGODA_TIERS = 9;
export const BASE_EAVE_HALF = 10.5;
export const EAVE_SHRINK = 0.75;
export const BODY_FRACTION = 0.5;
export const BODY_HEIGHT = 2.7;
export const ROOF_RISE = 3.4;
export const ROOF_LIFT = 1.7;
export const ROOF_OVERLAP = 0.4;
export const BEAM_HEIGHT = 0.4;
export const BEAM_FLARE = 0.55;
export const FACE_ANGLES = [0, Math.PI / 2, Math.PI, -Math.PI / 2] as const;
export const GOLD_TRIM = new Color("#e0a838");
/** Ba bậc đế đá thu dần lên thân tháp (nửa cạnh, độ cao). */
export const PLINTH_STEPS = [{ half: 12.8, height: 0.9 }, { half: 11.9, height: 0.9 }, { half: 11.0, height: 1.0 }] as const;

/** Nửa bề rộng mái hiên của tầng `tier` (0 = tầng đáy). */
export function eaveHalfWidth(tier: number): number {
  return BASE_EAVE_HALF - tier * EAVE_SHRINK;
}

export const TIER_PITCH = BODY_HEIGHT + ROOF_RISE * ROOF_OVERLAP;
export const PLINTH_HEIGHT = PLINTH_STEPS.reduce((sum, step) => sum + step.height, 0);

/** Cao độ sàn thân tầng `tier`. */
export function tierBaseY(tier: number): number {
  return PLINTH_HEIGHT + tier * TIER_PITCH;
}

/** Độ vểnh của góc mái so với mặt phẳng hiên. */
export function cornerLift(half: number): number {
  return ROOF_LIFT * (half / BASE_EAVE_HALF + 0.35);
}

/** Nửa cạnh thân tường tầng `tier`. */
export function wallHalfWidth(tier: number): number {
  return eaveHalfWidth(tier) * BODY_FRACTION;
}
