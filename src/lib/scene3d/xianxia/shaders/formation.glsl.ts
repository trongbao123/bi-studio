import { SKY_VERTEX } from "@/lib/scene3d/xianxia/shaders/sky.glsl";
import { glslFloat } from "@/lib/scene3d/xianxia/shaders/underwater.glsl";

/** Hằng số chung của vertex shader ấn phù văn và hàm CPU song sinh `sigilPosition`: khoảng bán kính quỹ đạo, bước nhân phase để chọn bán kính, chữ, cỡ, màu; hệ số tốc độ xoay. */
export const SIGIL_SHADER = { radiusMin: 15, radiusMax: 38, radiusStride: 13.37, glyphStride: 61.7, sizeStride: 7.31, tintStride: 3.77, spinBase: 0.6, spinSpread: 0.8 };

const TAU = (Math.PI * 2).toFixed(7);

/** Vòng phẳng nằm trong mặt XZ cục bộ; truyền toạ độ phẳng cho fragment. */
export const FORMATION_VERTEX = /* glsl */ `
varying vec2 vPlane;
void main() {
  vPlane = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * Vòng phù văn: dải giữa `uInner` và `uOuter` chia `uGlyphs` ô theo góc, mỗi ô lấy một chữ từ atlas (chọn theo băm ô + `uSalt`), chữ dựng đứng theo hướng ra ngoài;
 * hai mép là vạch sáng, nhịp sáng chạy vòng quanh theo `uTime`.
 */
export const FORMATION_FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uCells;
uniform float uTime;
uniform float uGlyphs;
uniform float uInner;
uniform float uOuter;
uniform float uSalt;
uniform vec3 uColor;
varying vec2 vPlane;

float hashOf(float value) {
  return fract(sin(value * 127.1 + 311.7) * 43758.5453);
}

void main() {
  float radius = length(vPlane);
  float across = clamp((radius - uInner) / (uOuter - uInner), 0.0, 1.0);
  float turn = atan(vPlane.y, vPlane.x) / ${TAU} + 0.5;
  float slot = turn * uGlyphs;
  float glyphIndex = floor(slot);
  float cell = floor(hashOf(glyphIndex + uSalt) * uCells * uCells);
  vec2 cellOrigin = vec2(mod(cell, uCells), floor(cell / uCells));
  vec2 inGlyph = vec2((fract(slot) - 0.06) / 0.88, (across - 0.1) / 0.8);
  float inside = step(0.0, inGlyph.x) * step(inGlyph.x, 1.0) * step(0.0, inGlyph.y) * step(inGlyph.y, 1.0);
  float coverage = texture2D(uAtlas, (cellOrigin + clamp(inGlyph, 0.0, 1.0)) / uCells).a * inside;
  float rim = (1.0 - smoothstep(0.02, 0.07, across)) + smoothstep(0.93, 0.98, across);
  float pulse = 0.72 + 0.28 * sin(uTime * 1.1 - turn * ${TAU} * 3.0 + uSalt);
  float level = (coverage * 1.15 + rim * 0.85 + 0.07) * pulse;
  gl_FragColor = vec4(uColor * level, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Cột sáng: trụ hở dựng theo ma trận instance; truyền uv, pháp tuyến trong không gian nhìn, pha riêng theo vị trí và cờ cột trục (đặt đúng tâm trận) cho fragment. */
export const PILLAR_VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalView;
varying float vSeed;
varying float vAxis;
void main() {
  mat4 model = modelMatrix * instanceMatrix;
  vUv = uv;
  vNormalView = normalize(mat3(viewMatrix * model) * normal);
  vSeed = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.291);
  vAxis = step(abs(instanceMatrix[3].x) + abs(instanceMatrix[3].z), 0.01);
  gl_Position = projectionMatrix * viewMatrix * model * vec4(position, 1.0);
}
`;

/** Cột sáng: nhạt dần về hai mép bên và lên đỉnh, dòng sáng chảy lên theo `uTime`; cột trục lam, cột ở nút vàng; `uStrength` mỏng đi theo mật độ. */
export const PILLAR_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uStrength;
uniform vec3 uGold;
uniform vec3 uBlue;
varying vec2 vUv;
varying vec3 vNormalView;
varying float vSeed;
varying float vAxis;
void main() {
  float facing = abs(normalize(vNormalView).z);
  float along = vUv.y;
  float core = pow(facing, 1.6);
  float fadeTop = pow(1.0 - along, 1.5);
  float fadeBase = smoothstep(0.0, 0.03, along);
  float flow = 0.7 + 0.3 * sin(along * 38.0 - uTime * 2.2 + vSeed * ${TAU});
  float level = core * fadeTop * fadeBase * flow * uStrength;
  vec3 color = mix(uGold, uBlue, vAxis);
  gl_FragColor = vec4(color * level, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Ấn phù văn: quad hướng về camera, vị trí tính hoàn toàn từ thuộc tính instance (`aStart`, `aSpeed`, `aPhase`) và `uTime`, khớp `sigilPosition` (CPU song sinh):
 * nổi lên theo `mod` trong hộp (`uBoxMin`, `uBoxHeight`), xoay quanh trục `uAxis` với bán kính lấy từ phase trong khoảng `uRadius`.
 * Uniform: uSpin (rad/s), uSize (nửa cạnh nhỏ nhất, lớn nhất), uCells (số ô mỗi cạnh atlas).
 */
export const SIGIL_VERTEX = /* glsl */ `
attribute vec3 aStart;
attribute float aSpeed;
attribute float aPhase;
uniform float uTime;
uniform vec3 uBoxMin;
uniform float uBoxHeight;
uniform vec2 uAxis;
uniform vec2 uRadius;
uniform float uSpin;
uniform vec2 uSize;
uniform float uCells;
varying vec2 vCell;
varying vec2 vCorner;
varying float vFade;
varying float vTint;
void main() {
  float rise = mod(aStart.y - uBoxMin.y + aSpeed * uTime, uBoxHeight);
  vec2 offset = aStart.xz - uAxis;
  float radius = mix(uRadius.x, uRadius.y, fract(aPhase * ${glslFloat(SIGIL_SHADER.radiusStride)}));
  float turn = atan(offset.y, offset.x) + uTime * uSpin * (${glslFloat(SIGIL_SHADER.spinBase)} + ${glslFloat(SIGIL_SHADER.spinSpread)} * aPhase);
  vec3 center = vec3(uAxis.x + radius * cos(turn), uBoxMin.y + rise, uAxis.y + radius * sin(turn));
  float along = rise / uBoxHeight;
  vFade = smoothstep(0.0, 0.12, along) * (1.0 - smoothstep(0.7, 1.0, along));
  float glyph = floor(fract(aPhase * ${glslFloat(SIGIL_SHADER.glyphStride)}) * uCells * uCells);
  vCell = vec2(mod(glyph, uCells), floor(glyph / uCells)) / uCells;
  vCorner = position.xy;
  vTint = fract(aPhase * ${glslFloat(SIGIL_SHADER.tintStride)});
  vec4 mvPosition = viewMatrix * modelMatrix * vec4(center, 1.0);
  mvPosition.xy += position.xy * mix(uSize.x, uSize.y, fract(aPhase * ${glslFloat(SIGIL_SHADER.sizeStride)}));
  gl_Position = projectionMatrix * mvPosition;
}
`;

/** Ấn phù văn: chữ lấy từ atlas trong khung tròn, vàng hoặc lam theo phase, mờ dần ở đáy và đỉnh hộp. */
export const SIGIL_FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uCells;
uniform vec3 uGold;
uniform vec3 uBlue;
varying vec2 vCell;
varying vec2 vCorner;
varying float vFade;
varying float vTint;
void main() {
  float distanceToCenter = length(vCorner);
  float frame = smoothstep(0.84, 0.88, distanceToCenter) * (1.0 - smoothstep(0.9, 0.94, distanceToCenter));
  vec2 glyphUv = vCorner / 0.8 * 0.5 + 0.5;
  float inside = step(0.0, glyphUv.x) * step(glyphUv.x, 1.0) * step(0.0, glyphUv.y) * step(glyphUv.y, 1.0);
  float coverage = texture2D(uAtlas, vCell + clamp(glyphUv, 0.0, 1.0) / uCells).a * inside;
  float disc = (1.0 - smoothstep(0.7, 0.8, distanceToCenter)) * 0.03;
  float level = (coverage * 1.5 + frame * 0.12 + disc) * vFade;
  if (level < 0.01) discard;
  vec3 color = mix(uGold, uBlue, step(0.5, vTint));
  gl_FragColor = vec4(color * level, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const NEBULA_SKY_VERTEX = SKY_VERTEX;

/**
 * Vòm trời tinh vân: không có chân trời (bệ đá lơ lửng giữa không gian), chàm đen dần theo hướng nhìn, hai lớp nhiễu fbm tạo dải tinh vân lam ngọc và hổ phách phủ cả vòm,
 * quầng vàng về phía tâm trận `uFocus`; `uBelow` là màu hướng nhìn thẳng xuống.
 */
export const NEBULA_SKY_FRAGMENT = /* glsl */ `
varying vec3 vDirection;
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uNebulaA;
uniform vec3 uNebulaB;
uniform vec3 uGlow;
uniform vec3 uBelow;
uniform vec3 uFocus;

float hash3(vec3 cell) {
  return fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

float valueNoise(vec3 point) {
  vec3 cell = floor(point);
  vec3 blend = fract(point);
  blend = blend * blend * (3.0 - 2.0 * blend);
  float x00 = mix(hash3(cell), hash3(cell + vec3(1.0, 0.0, 0.0)), blend.x);
  float x10 = mix(hash3(cell + vec3(0.0, 1.0, 0.0)), hash3(cell + vec3(1.0, 1.0, 0.0)), blend.x);
  float x01 = mix(hash3(cell + vec3(0.0, 0.0, 1.0)), hash3(cell + vec3(1.0, 0.0, 1.0)), blend.x);
  float x11 = mix(hash3(cell + vec3(0.0, 1.0, 1.0)), hash3(cell + vec3(1.0, 1.0, 1.0)), blend.x);
  return mix(mix(x00, x10, blend.y), mix(x01, x11, blend.y), blend.z);
}

float fbm(vec3 point) {
  float sum = 0.0;
  float weight = 0.5;
  for (int octave = 0; octave < 5; octave++) {
    sum += valueNoise(point) * weight;
    point = point * 2.03 + vec3(1.7, 9.2, 4.1);
    weight *= 0.5;
  }
  return sum;
}

void main() {
  vec3 dir = normalize(vDirection);
  float up = dir.y;
  vec3 color = mix(uBelow, uHorizon, smoothstep(-0.75, 0.05, up));
  color = mix(color, uMid, smoothstep(0.0, 0.35, up));
  color = mix(color, uZenith, smoothstep(0.3, 0.95, up));
  float broad = fbm(dir * 2.1 + vec3(3.1, 0.0, 1.7));
  float fine = fbm(dir * 5.2 + vec3(7.4, 2.2, 0.6));
  float lane = smoothstep(0.4, 0.76, broad) * (0.45 + 0.55 * fine);
  float ember = pow(smoothstep(0.5, 0.86, fine), 2.0) * smoothstep(0.3, 0.7, broad);
  color += uNebulaA * lane * 1.8 + uNebulaB * ember * 1.4;
  float toFocus = max(dot(dir, uFocus), 0.0);
  color += uGlow * (pow(toFocus, 6.0) * 0.5 + pow(toFocus, 40.0) * 0.4);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
