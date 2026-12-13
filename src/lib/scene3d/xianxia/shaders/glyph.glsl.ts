import { FOG_VISIBILITY_CHUNK } from "@/lib/scene3d/xianxia/shaders/sea-life.glsl";

/**
 * Ánh chữ: quad hướng về camera, vị trí tính hoàn toàn từ thuộc tính instance (`aStart`, `aSpeed`, `aPhase`) và `uTime`, khớp `glyphPosition` (CPU song sinh):
 * nổi lên theo `mod` trong hộp (`uBoxMin`, `uBoxHeight`), quay quanh trục `uAxis` với bán kính theo vòng chữ `uRings` (chọn từ phase). Chữ lấy từ phase: `floor(fract(aPhase * 61.7) * 64)`.
 * Uniform: uSpin (rad/s), uSize (nửa cạnh nhỏ nhất, lớn nhất), uCells (số ô mỗi cạnh atlas).
 */
export const GLYPH_VERTEX = /* glsl */ `
attribute vec3 aStart;
attribute float aSpeed;
attribute float aPhase;
uniform float uTime;
uniform vec3 uBoxMin;
uniform float uBoxHeight;
uniform vec2 uAxis;
uniform vec3 uRings;
uniform float uSpin;
uniform vec2 uSize;
uniform float uCells;
varying vec2 vCell;
varying vec2 vCorner;
varying float vFade;
#include <fog_pars_vertex>
void main() {
  float rise = mod(aStart.y - uBoxMin.y + aSpeed * uTime, uBoxHeight);
  vec2 offset = aStart.xz - uAxis;
  float ring = floor(fract(aPhase * 13.37) * 3.0);
  float radius = ring < 0.5 ? uRings.x : (ring < 1.5 ? uRings.y : uRings.z);
  float turn = atan(offset.y, offset.x) + uTime * uSpin * (0.6 + 0.8 * aPhase);
  vec3 center = vec3(uAxis.x + radius * cos(turn), uBoxMin.y + rise, uAxis.y + radius * sin(turn));
  float along = rise / uBoxHeight;
  vFade = smoothstep(0.0, 0.1, along) * (1.0 - smoothstep(0.82, 1.0, along));
  float glyph = floor(fract(aPhase * 61.7) * uCells * uCells);
  vCell = vec2(mod(glyph, uCells), floor(glyph / uCells)) / uCells;
  vCorner = position.xy * 0.5 + 0.5;
  vec4 mvPosition = viewMatrix * modelMatrix * vec4(center, 1.0);
  mvPosition.xy += position.xy * mix(uSize.x, uSize.y, fract(aPhase * 7.31));
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

/** Ánh chữ: đọc độ phủ ở alpha của atlas phù văn, nhân màu vàng HDR, mờ dần theo sương và theo độ cao; vẽ cộng màu. */
export const GLYPH_FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform vec3 uColor;
uniform float uCells;
varying vec2 vCell;
varying vec2 vCorner;
varying float vFade;
#include <fog_pars_fragment>
${FOG_VISIBILITY_CHUNK}
void main() {
  float coverage = texture2D(uAtlas, vCell + vCorner / uCells).a;
  float level = coverage * vFade * fogVisibility() * 0.85;
  if (level < 0.01) discard;
  gl_FragColor = vec4(uColor, level);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
