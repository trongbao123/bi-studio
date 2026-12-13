import { FOG_VISIBILITY_CHUNK } from "@/lib/scene3d/xianxia/shaders/sea-life.glsl";
import { glslFloat } from "@/lib/scene3d/xianxia/shaders/underwater.glsl";

/** Hằng số chung của vertex shader ánh chữ và hàm CPU song sinh `glyphPosition`: bước nhân phase để chọn vòng, chữ, cỡ; số vòng; hệ số tốc độ xoay. */
export const GLYPH_SHADER = { ringCount: 3, ringStride: 13.37, glyphStride: 61.7, sizeStride: 7.31, spinBase: 0.6, spinSpread: 0.8 };

/**
 * Ánh chữ: quad hướng về camera, vị trí tính hoàn toàn từ thuộc tính instance (`aStart`, `aSpeed`, `aPhase`) và `uTime`, khớp `glyphPosition` (CPU song sinh):
 * nổi lên theo `mod` trong hộp (`uBoxMin`, `uBoxHeight`), quay quanh trục `uAxis` với bán kính theo vòng chữ `uRings` (chọn từ phase). Chữ lấy từ phase: `floor(fract(aPhase * glyphStride) * ô atlas)`.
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
  float ring = floor(fract(aPhase * ${glslFloat(GLYPH_SHADER.ringStride)}) * ${glslFloat(GLYPH_SHADER.ringCount)});
  float radius = ring < 0.5 ? uRings.x : (ring < 1.5 ? uRings.y : uRings.z);
  float turn = atan(offset.y, offset.x) + uTime * uSpin * (${glslFloat(GLYPH_SHADER.spinBase)} + ${glslFloat(GLYPH_SHADER.spinSpread)} * aPhase);
  vec3 center = vec3(uAxis.x + radius * cos(turn), uBoxMin.y + rise, uAxis.y + radius * sin(turn));
  float along = rise / uBoxHeight;
  vFade = smoothstep(0.0, 0.1, along) * (1.0 - smoothstep(0.82, 1.0, along));
  float glyph = floor(fract(aPhase * ${glslFloat(GLYPH_SHADER.glyphStride)}) * uCells * uCells);
  vCell = vec2(mod(glyph, uCells), floor(glyph / uCells)) / uCells;
  vCorner = position.xy * 0.5 + 0.5;
  vec4 mvPosition = viewMatrix * modelMatrix * vec4(center, 1.0);
  mvPosition.xy += position.xy * mix(uSize.x, uSize.y, fract(aPhase * ${glslFloat(GLYPH_SHADER.sizeStride)}));
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

/** Ánh chữ: đọc độ phủ ở alpha của atlas phù văn, tô màu vàng, mờ dần theo sương và theo độ cao; vẽ pha màu thường để vàng không bị nền xanh kéo về trắng. */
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
