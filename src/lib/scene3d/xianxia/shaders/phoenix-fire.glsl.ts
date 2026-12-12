const FIRE_PALETTE = /* glsl */ `
const vec3 WHITE_HOT = vec3(1.0, 0.86, 0.5);
const vec3 GOLD = vec3(1.0, 0.68, 0.1);
const vec3 ORANGE = vec3(1.0, 0.27, 0.02);
const vec3 RED = vec3(0.82, 0.04, 0.03);

float hash21(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}

float valueNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  vec2 eased = local * local * (3.0 - 2.0 * local);
  float lower = mix(hash21(cell), hash21(cell + vec2(1.0, 0.0)), eased.x);
  float upper = mix(hash21(cell + vec2(0.0, 1.0)), hash21(cell + vec2(1.0, 1.0)), eased.x);
  return mix(lower, upper, eased.y);
}

vec3 fireRamp(float heat) {
  vec3 warm = mix(GOLD, ORANGE, smoothstep(0.0, 0.55, heat));
  return mix(warm, RED, smoothstep(0.45, 1.0, heat));
}
`;

/**
 * Đỉnh dùng chung cho thân, cánh và lông đuôi: `FLAP` vỗ cánh quanh trục dọc thân (góc nội suy từ `uFlap` ở gốc cánh sang `uFlapLag` ở đầu cánh),
 * `SWAY` lắc lông đuôi theo sóng chạy dọc lông. `uv` cánh = (sải 0..1, dây cung 0..1); `uv` lông đuôi = (ngang 0..1, dọc 0..1).
 */
export const PHOENIX_FIRE_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uFlap;
uniform float uFlapLag;
varying vec2 vUv;
varying vec3 vLocal;
varying vec3 vNormalView;
varying vec3 vViewPosition;

void main() {
  vec3 shaped = position;
  #ifdef FLAP
    float angle = mix(uFlap, uFlapLag, uv.x);
    float cosAngle = cos(angle);
    float sinAngle = sin(angle);
    shaped = vec3(shaped.x * cosAngle - shaped.y * sinAngle, shaped.x * sinAngle + shaped.y * cosAngle, shaped.z);
    shaped.z -= 0.9 * uv.x * uv.x * (uFlapLag - uFlap);
  #endif
  #ifdef SWAY
    float sway = sin(uTime * 2.8 - uv.y * 7.0 + position.x * 3.0) * 0.5 * smoothstep(0.0, 1.0, uv.y);
    shaped.x += sway;
    shaped.y += sin(uTime * 2.1 - uv.y * 5.0) * 0.3 * uv.y;
  #endif
  vUv = uv;
  vLocal = position;
  #ifdef HAS_NORMAL
    vNormalView = normalize(normalMatrix * normal);
  #else
    vNormalView = vec3(0.0, 0.0, 1.0);
  #endif
  vec4 viewPosition = modelViewMatrix * vec4(shaped, 1.0);
  vViewPosition = -viewPosition.xyz;
  gl_Position = projectionMatrix * viewPosition;
}
`;

/**
 * Lửa phượng: `MODE_BODY` thân vàng trắng → đỏ theo trục z kèm viền fresnel, `MODE_WING` cánh lông vũ có trục lông sáng và mép cháy nhiễu,
 * `MODE_BLADE` lông đuôi mềm dần về đầu mút. Giá trị > 1 để bloom bắt phần phát sáng.
 */
export const PHOENIX_FIRE_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying vec3 vLocal;
varying vec3 vNormalView;
varying vec3 vViewPosition;
${FIRE_PALETTE}

#ifdef MODE_BODY
void main() {
  float heat = clamp((1.8 - vLocal.z) / 3.4, 0.0, 1.0);
  vec3 color = mix(WHITE_HOT, fireRamp(heat * 0.9), smoothstep(0.0, 0.05, heat));
  float facing = clamp(dot(normalize(vNormalView), normalize(vViewPosition)), 0.0, 1.0);
  float rim = pow(1.0 - facing, 2.2);
  float flicker = 0.85 + 0.3 * valueNoise(vec2(vLocal.z * 5.0 - uTime * 4.0, vLocal.x * 7.0 + vLocal.y * 5.0));
  color = color * flicker * (0.62 + 0.3 * facing) + GOLD * rim * 0.9;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
#endif

#ifdef MODE_WING
const float FEATHERS = 11.0;

void main() {
  float span = vUv.x;
  float chord = vUv.y;
  float slanted = span * FEATHERS + chord * 0.55;
  float inFeather = fract(slanted);
  float taper = abs(inFeather * 2.0 - 1.0);
  float notch = (0.18 + 0.34 * span) * smoothstep(0.04, 0.4, span) * pow(taper, 2.1);
  float tongues = valueNoise(vec2(span * 22.0, chord * 4.0 - uTime * 3.2)) - 0.5;
  float cut = 1.0 - notch + tongues * 0.1 * chord;
  float edge = cut - chord;
  float inside = smoothstep(0.0, 0.035, edge);
  float tipRound = smoothstep(1.0, 0.965, span);

  float heat = clamp(0.12 + 0.4 * chord + 0.7 * span, 0.0, 1.0);
  vec3 color = fireRamp(heat);
  float flicker = 0.88 + 0.32 * valueNoise(vec2(span * 16.0 + uTime * 0.7, chord * 5.0 - uTime * 2.6));
  float shaft = smoothstep(0.1, 0.0, abs(inFeather - 0.5)) * smoothstep(0.12, 0.4, chord);
  float rim = smoothstep(0.1, 0.0, edge) * (1.0 + 0.6 * smoothstep(0.3, 1.0, span));
  float leading = smoothstep(0.1, 0.0, chord);
  color = color * flicker * 0.95 + GOLD * shaft * 0.45 + WHITE_HOT * (rim * 0.9 + leading * 0.5);
  float fade = 1.0 - 0.45 * smoothstep(0.55, 1.0, chord);
  float alpha = inside * tipRound * fade * smoothstep(0.0, 0.03, span + 0.02);
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
#endif

#ifdef MODE_BLADE
void main() {
  float across = abs(vUv.x * 2.0 - 1.0);
  float along = vUv.y;
  float heat = clamp(0.2 + 0.75 * along, 0.0, 1.0);
  vec3 color = fireRamp(heat) * (0.8 + 0.3 * valueNoise(vec2(along * 9.0 - uTime * 3.0, vUv.x * 4.0)));
  float shaft = smoothstep(0.16, 0.0, across);
  float vane = smoothstep(1.0, 0.7, across);
  color += GOLD * shaft * 0.5 + WHITE_HOT * smoothstep(0.2, 0.0, along) * 0.4;
  float alpha = vane * (1.0 - smoothstep(0.55, 1.0, along)) * smoothstep(0.0, 0.06, along);
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
#endif
`;

/** Dải đuôi dài: mỗi điểm vệt có hai đỉnh trùng vị trí, đẩy lệch ngang màn hình theo `aSide` để dải luôn quay mặt về camera. */
export const PHOENIX_RIBBON_VERTEX = /* glsl */ `
attribute vec3 aTangent;
attribute float aSide;
attribute float aIndex;
uniform float uCount;
uniform float uWidth;
varying float vAlong;
varying float vSide;

void main() {
  float along = aIndex / max(uCount - 1.0, 1.0);
  vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
  vec3 tangentView = mat3(modelViewMatrix) * aTangent;
  vec2 across = normalize(vec2(-tangentView.y, tangentView.x) + vec2(1e-4, 0.0));
  float width = uWidth * smoothstep(0.0, 0.08, along) * pow(1.0 - along, 0.85);
  viewPosition.xy += across * aSide * width;
  vAlong = along;
  vSide = aSide;
  gl_Position = projectionMatrix * viewPosition;
}
`;

/** Lõi trắng vàng ở giữa dải, sang cam rồi đỏ và tắt dần về cuối; sọc sáng chạy dọc dải. */
export const PHOENIX_RIBBON_FRAGMENT = /* glsl */ `
uniform float uTime;
varying float vAlong;
varying float vSide;
${FIRE_PALETTE}

void main() {
  float core = exp(-pow(abs(vSide) * 1.9, 2.0));
  vec3 color = mix(GOLD, fireRamp(vAlong * 1.2), smoothstep(0.0, 0.35, vAlong));
  float streak = 0.75 + 0.25 * sin(vAlong * 46.0 - uTime * 9.0);
  color = (color + GOLD * core * smoothstep(0.5, 0.0, vAlong) * 0.5) * (0.85 + 0.5 * (1.0 - vAlong)) * streak;
  float alpha = core * pow(1.0 - vAlong, 0.9) * 0.9;
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Hạt lửa là hình vuông quay mặt về camera, kích thước theo đơn vị thế giới nên không phụ thuộc độ phân giải khung. */
export const PHOENIX_EMBER_VERTEX = /* glsl */ `
attribute vec2 aCorner;
attribute float aAge;
attribute float aSeed;
uniform float uSize;
varying vec2 vCorner;
varying float vAge;
varying float vSeed;

void main() {
  vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
  float size = uSize * (0.5 + 0.9 * aSeed) * (1.0 - 0.75 * aAge);
  viewPosition.xy += aCorner * size;
  vCorner = aCorner;
  vAge = aAge;
  vSeed = aSeed;
  gl_Position = projectionMatrix * viewPosition;
}
`;

/** Hạt sáng trắng vàng khi mới rơi, đỏ sẫm rồi tắt khi hết tuổi; nhấp nháy theo hạt. */
export const PHOENIX_EMBER_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec2 vCorner;
varying float vAge;
varying float vSeed;
${FIRE_PALETTE}

void main() {
  float distanceFromCenter = length(vCorner);
  float glow = exp(-distanceFromCenter * distanceFromCenter * 4.5);
  float core = smoothstep(0.45, 0.0, distanceFromCenter);
  vec3 color = mix(WHITE_HOT, fireRamp(vAge * 1.1), smoothstep(0.0, 0.35, vAge));
  float twinkle = 0.7 + 0.3 * sin(uTime * 14.0 + vSeed * 40.0);
  float alpha = glow * (1.0 - smoothstep(0.55, 1.0, vAge)) * twinkle * step(distanceFromCenter, 1.0);
  gl_FragColor = vec4(color * (1.0 + core * 1.2), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
