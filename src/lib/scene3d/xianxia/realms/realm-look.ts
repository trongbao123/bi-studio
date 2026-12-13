import { GRADE } from "@/lib/scene3d/xianxia/grade";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { BLOOM_SETTINGS } from "@/lib/scene3d/xianxia/post-fx";
import { MOON_DIRECTION } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

export type Rgb = readonly [number, number, number];

/** Màu thân mây (lõi chàm-xám đêm) và màu mép sáng bạc-xanh ngọc phía trăng. */
export const CLOUD_PALETTE = { body: [0.06, 0.09, 0.18], rim: [0.2, 0.4, 0.44] } as const satisfies Record<string, Rgb>;

export type GradeSettings = { shadowTint: Rgb; highlightTint: Rgb; contrast: number; saturation: number; vignette: number };

export type ActorCast = { dragon: boolean; phoenix: boolean };

/**
 * Diện mạo của một cõi: màu mây chuyển cảnh (`veil`, `veilRim`), hướng tới đèn chính (`keyLight`, vector đơn vị),
 * độ phơi sáng, chỉnh màu, bloom, sóng nhiệt (`haze`, độ lệch UV tối đa) và nhân vật hiện trong cõi.
 */
export type RealmLook = {
  veil: Rgb;
  veilRim: Rgb;
  keyLight: Vec3;
  exposure: number;
  grade: GradeSettings;
  bloomStrength: number;
  haze: number;
  cast: ActorCast;
};

/** Phần của look chạy trong chuỗi hậu kỳ. */
export type PostLook = Pick<RealmLook, "grade" | "bloomStrength" | "haze">;

/** Look Tiên cảnh: đúng giá trị đang chạy (grade, bloom toàn cục) và màu mây hiện có. */
export const TIEN_CANH_LOOK: RealmLook = {
  veil: CLOUD_PALETTE.body,
  veilRim: CLOUD_PALETTE.rim,
  keyLight: [...MOON_DIRECTION],
  exposure: 1,
  grade: { shadowTint: GRADE.shadowTint, highlightTint: GRADE.highlightTint, contrast: GRADE.contrast, saturation: GRADE.saturation, vignette: GRADE.vignette },
  bloomStrength: BLOOM_SETTINGS.strength,
  haze: 0,
  cast: { dragon: true, phoenix: true },
};

const KEY_LIGHT_UNIT_TOLERANCE = 1e-2;
const EXPOSURE_RANGE = { min: 0.5, max: 2 } as const;
const BLOOM_MAX = 1.5;
const HAZE_MAX = 0.01;
const CAST_SWITCH_WEIGHT = 0.5;
const MIN_KEY_LIGHT_LENGTH = 1e-6;

const isInUnitRange = (value: number): boolean => value >= 0 && value <= 1;
const isInRange = (value: number, min: number, max: number): boolean => value >= min && value <= max;
const isFiniteTriple = (color: Rgb): boolean => color.every(Number.isFinite);

/** Look hợp lệ: màu mây trong [0,1], hướng đèn đơn vị, các số nằm trong dải an toàn, có ít nhất một nhân vật. */
export function isValidLook(look: RealmLook): boolean {
  const [x, y, z] = look.keyLight;
  const keyLightIsUnit = Math.abs(Math.hypot(x, y, z) - 1) <= KEY_LIGHT_UNIT_TOLERANCE;
  const veilsInRange = look.veil.every(isInUnitRange) && look.veilRim.every(isInUnitRange);
  const gradeIsFinite = isFiniteTriple(look.grade.shadowTint) && isFiniteTriple(look.grade.highlightTint) && [look.grade.contrast, look.grade.saturation, look.grade.vignette].every(Number.isFinite);
  const numbersInRange = isInRange(look.exposure, EXPOSURE_RANGE.min, EXPOSURE_RANGE.max) && isInRange(look.bloomStrength, 0, BLOOM_MAX) && isInRange(look.haze, 0, HAZE_MAX);
  return keyLightIsUnit && veilsInRange && gradeIsFinite && numbersInRange && (look.cast.dragon || look.cast.phoenix);
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

const lerp = (from: number, to: number, weight: number): number => from + (to - from) * weight;

function mixTripleInto(from: Rgb, to: Rgb, weight: number, out: Rgb): void {
  const target = out as unknown as number[];
  for (let axis = 0; axis < 3; axis += 1) target[axis] = lerp(from[axis], to[axis], weight);
}

/** Nội suy hướng đèn rồi chuẩn hoá; hai hướng đối nhau (tổng gần 0) thì lấy hướng của phía có trọng số lớn hơn. */
function mixKeyLightInto(from: Vec3, to: Vec3, weight: number, out: Vec3): void {
  const x = lerp(from[0], to[0], weight);
  const y = lerp(from[1], to[1], weight);
  const z = lerp(from[2], to[2], weight);
  const length = Math.hypot(x, y, z);
  if (length >= MIN_KEY_LIGHT_LENGTH) {
    out[0] = x / length;
    out[1] = y / length;
    out[2] = z / length;
    return;
  }
  const dominant = weight >= CAST_SWITCH_WEIGHT ? to : from;
  out[0] = dominant[0];
  out[1] = dominant[1];
  out[2] = dominant[2];
}

/**
 * Nội suy look `a` → `b` với trọng số `w` (kẹp [0,1]) vào `out`; không cấp phát.
 *
 * @remarks `cast` lấy của `b` từ `w ≥ 0,5`; `out` có thể trùng `a` hoặc `b`.
 */
export function mixLook(a: RealmLook, b: RealmLook, w: number, out: RealmLook): RealmLook {
  const weight = clamp01(w);
  mixTripleInto(a.veil, b.veil, weight, out.veil);
  mixTripleInto(a.veilRim, b.veilRim, weight, out.veilRim);
  mixKeyLightInto(a.keyLight, b.keyLight, weight, out.keyLight);
  out.exposure = lerp(a.exposure, b.exposure, weight);
  mixTripleInto(a.grade.shadowTint, b.grade.shadowTint, weight, out.grade.shadowTint);
  mixTripleInto(a.grade.highlightTint, b.grade.highlightTint, weight, out.grade.highlightTint);
  out.grade.contrast = lerp(a.grade.contrast, b.grade.contrast, weight);
  out.grade.saturation = lerp(a.grade.saturation, b.grade.saturation, weight);
  out.grade.vignette = lerp(a.grade.vignette, b.grade.vignette, weight);
  out.bloomStrength = lerp(a.bloomStrength, b.bloomStrength, weight);
  out.haze = lerp(a.haze, b.haze, weight);
  const castSource = weight >= CAST_SWITCH_WEIGHT ? b.cast : a.cast;
  out.cast.dragon = castSource.dragon;
  out.cast.phoenix = castSource.phoenix;
  return out;
}
