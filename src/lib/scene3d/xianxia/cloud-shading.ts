export type Rgb = readonly [number, number, number];

/** Độ phủ mây: ngưỡng mật độ lúc thưa/lúc kín (nằm giữa dải mật độ fbm 0,3–0,72 để đỉnh phủ vẫn có chỗ dày chỗ mỏng), độ mềm mép, độ đục tối thiểu khi gần đỉnh, và đoạn `sealFrom..sealTo` mà độ đục tối thiểu nâng dần lên 1 để khung đổi cõi (opacity >= `sealTo`) kín hẳn. */
export const COVERAGE = { thresholdSparse: 0.98, thresholdFull: 0.42, softness: 0.18, curve: 0.85, fillFrom: 0.7, peakFloor: 0.9, sealFrom: 0.85, sealTo: 0.98 } as const;

/** Ba lớp noise (xa, giữa, gần): tỉ lệ, hệ số trôi theo `uFlow`, độ lệch, trọng số vào mật độ. */
export const LAYERS = {
  far: { scale: 1.1, flow: 0.5, shift: 3, weight: 0.4 },
  mid: { scale: 1.9, flow: 1, shift: 7, weight: 0.33 },
  near: { scale: 2.7, flow: 1.8, shift: 0, weight: 0.27 },
} as const;

/** Bước dịch về phía trăng để lấy mẫu "đối diện ánh sáng" (đơn vị noise). */
export const LIGHT_STEP = [0.05, 0.075] as const;
export const NOISE_SCALE = 0.25;
const SLOPE_WEIGHT = { near: 0.35, mid: 0.65 } as const;
const SHADE = { base: 0.5, gain: 4.5, rimGain: 6, rimEnd: 0.5 } as const;
const CORE = { from: 0.25, to: 0.8, weights: [0.4, 0.4, 0.2], darken: 0.45 } as const;
const BASE_MIX = { floor: 0.25, span: 0.5 } as const;
const RIM_LEVEL = { base: 0.5, bright: 0.7 } as const;
const HOLLOW = [0.1, 0.18, 0.34] as const;
const FAR_HAZE = { tint: [0.7, 0.9, 1.0], strength: 0.3 } as const;

/** Màu thân mây (lõi chàm-xám đêm) và màu mép sáng bạc-xanh ngọc phía trăng. */
export const CLOUD_PALETTE = { body: [0.06, 0.09, 0.18], rim: [0.2, 0.4, 0.44] } as const satisfies Record<string, Rgb>;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const ratio = clamp01((value - edge0) / (edge1 - edge0));
  return ratio * ratio * (3 - 2 * ratio);
};

/** Mẫu noise của một điểm màn hình: ba lớp tại điểm đó và hai mẫu lệch về phía trăng để suy ra độ dốc. */
export type CloudSample = { far: number; mid: number; near: number; litMid: number; litNear: number };

/**
 * Độ đục của mây tại điểm có mật độ `density` (0..1) khi lớp phủ ở mức `opacity`: mây thưa thì chỗ mỏng trong suốt, chỗ dày đục;
 * ngưỡng dịch dần vào giữa dải mật độ thật nên ở đỉnh phủ vẫn có chỗ dày/mỏng, chỗ mỏng không dưới `peakFloor`, rồi nâng lên 1 khi opacity tới `sealTo` để che kín chỗ đổi cõi (độ sáng tối vẫn do `shadeCloud` tô, không do alpha).
 * Công thức khớp `cloudAlpha` trong shader.
 */
export function cloudAlpha(opacity: number, density: number): number {
  const threshold = COVERAGE.thresholdSparse + (COVERAGE.thresholdFull - COVERAGE.thresholdSparse) * opacity ** COVERAGE.curve;
  const shape = smoothstep(threshold, threshold + COVERAGE.softness, density);
  const fill = smoothstep(COVERAGE.fillFrom, COVERAGE.sealTo, opacity);
  const floor = COVERAGE.peakFloor + (1 - COVERAGE.peakFloor) * smoothstep(COVERAGE.sealFrom, COVERAGE.sealTo, opacity);
  const filled = floor + (1 - floor) * shape;
  return shape + (filled - shape) * fill;
}

export const cloudDensity = (sample: CloudSample): number => LAYERS.far.weight * sample.far + LAYERS.mid.weight * sample.mid + LAYERS.near.weight * sample.near;

/** Màu và độ đục của một điểm mây; khớp `cloudShade` trong shader. Mép sáng ở phía trăng (độ dốc mật độ âm), lõi dày tối hơn mép. */
export function shadeCloud(sample: CloudSample, opacity: number, palette: { body: Rgb; rim: Rgb } = CLOUD_PALETTE): { color: [number, number, number]; alpha: number } {
  const slope = SLOPE_WEIGHT.near * (sample.near - sample.litNear) + SLOPE_WEIGHT.mid * (sample.mid - sample.litMid);
  const shade = clamp01(SHADE.base + slope * SHADE.gain);
  const lit = smoothstep(0, SHADE.rimEnd, -slope * SHADE.rimGain);
  const core = smoothstep(CORE.from, CORE.to, CORE.weights[0] * sample.near + CORE.weights[1] * sample.mid + CORE.weights[2] * sample.far);
  const haze = (1 - core) * FAR_HAZE.strength * sample.far;
  const color: [number, number, number] = [0, 0, 0];
  for (let channel = 0; channel < 3; channel++) {
    const hollow = palette.body[channel] * HOLLOW[channel];
    const base = hollow + (palette.body[channel] - hollow) * (BASE_MIX.floor + BASE_MIX.span * shade);
    const hazed = base + (palette.body[channel] * FAR_HAZE.tint[channel] - base) * haze;
    color[channel] = hazed * (1 - CORE.darken * core) + palette.rim[channel] * lit * (RIM_LEVEL.base + RIM_LEVEL.bright * (1 - core));
  }
  return { color, alpha: cloudAlpha(opacity, cloudDensity(sample)) };
}

const f = (value: number): string => value.toFixed(4);
const vec3 = (value: readonly number[]): string => `vec3(${value.map(f).join(", ")})`;
const layerCode = (name: keyof typeof LAYERS): string => `cloudFbm(point * ${f(LAYERS[name].scale)} + uFlow * ${f(LAYERS[name].flow)} + ${f(LAYERS[name].shift)})`;
const litCode = (name: "mid" | "near"): string => `cloudFbm((point * ${f(LAYERS[name].scale)} + uFlow * ${f(LAYERS[name].flow)} + ${f(LAYERS[name].shift)}) + LIGHT_STEP * ${f(LAYERS[name].scale)})`;

/** GLSL của `cloudAlpha` + `cloudShade` + lấy mẫu ba lớp, sinh từ cùng hằng với bản TS; cần `uColor`, `uRimColor`, `uFlow`, `cloudFbm(vec2)` có sẵn. */
export const CLOUD_SHADING_GLSL = /* glsl */ `
const vec2 LIGHT_STEP = vec2(${LIGHT_STEP.map(f).join(", ")});

float cloudAlpha(float opacity, float density) {
  float threshold = mix(${f(COVERAGE.thresholdSparse)}, ${f(COVERAGE.thresholdFull)}, pow(opacity, ${f(COVERAGE.curve)}));
  float shape = smoothstep(threshold, threshold + ${f(COVERAGE.softness)}, density);
  float fill = smoothstep(${f(COVERAGE.fillFrom)}, ${f(COVERAGE.sealTo)}, opacity);
  float floorAlpha = ${f(COVERAGE.peakFloor)} + ${f(1 - COVERAGE.peakFloor)} * smoothstep(${f(COVERAGE.sealFrom)}, ${f(COVERAGE.sealTo)}, opacity);
  float filled = floorAlpha + (1.0 - floorAlpha) * shape;
  return mix(shape, filled, fill);
}

vec4 cloudShade(vec2 point, float opacity) {
  float farLayer = ${layerCode("far")};
  float midLayer = ${layerCode("mid")};
  float nearLayer = ${layerCode("near")};
  float density = ${f(LAYERS.far.weight)} * farLayer + ${f(LAYERS.mid.weight)} * midLayer + ${f(LAYERS.near.weight)} * nearLayer;
  float slope = ${f(SLOPE_WEIGHT.near)} * (nearLayer - ${litCode("near")}) + ${f(SLOPE_WEIGHT.mid)} * (midLayer - ${litCode("mid")});
  float shade = clamp(${f(SHADE.base)} + slope * ${f(SHADE.gain)}, 0.0, 1.0);
  float lit = smoothstep(0.0, ${f(SHADE.rimEnd)}, -slope * ${f(SHADE.rimGain)});
  float core = smoothstep(${f(CORE.from)}, ${f(CORE.to)}, ${f(CORE.weights[0])} * nearLayer + ${f(CORE.weights[1])} * midLayer + ${f(CORE.weights[2])} * farLayer);
  float haze = (1.0 - core) * ${f(FAR_HAZE.strength)} * farLayer;
  vec3 hollow = uColor * ${vec3(HOLLOW)};
  vec3 base = mix(hollow, uColor, ${f(BASE_MIX.floor)} + ${f(BASE_MIX.span)} * shade);
  base = mix(base, uColor * ${vec3(FAR_HAZE.tint)}, haze);
  vec3 color = base * (1.0 - ${f(CORE.darken)} * core) + uRimColor * lit * (${f(RIM_LEVEL.base)} + ${f(RIM_LEVEL.bright)} * (1.0 - core));
  return vec4(color, cloudAlpha(opacity, density));
}
`;
