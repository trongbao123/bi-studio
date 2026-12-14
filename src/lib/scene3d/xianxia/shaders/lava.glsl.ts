import { glslFloat } from "@/lib/scene3d/xianxia/shaders/underwater.glsl";

/** Hằng số chung của vertex shader than hồng/khói và hàm CPU song sinh `emberPose`: biên độ lắc ngang (đơn vị) và tốc độ pha lắc (rad/s). */
export const EMBER_SHADER = { sway: 2.5, swayRate: 0.7 };

const TAU = (Math.PI * 2).toFixed(7);

/** Mặt dung nham nằm ngang; truyền toạ độ thế giới cho fragment. */
export const LAVA_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/**
 * Biển dung nham: hai lớp voronoi trôi theo `uTime` (lớp mịn hơn 2,7 lần). Mép ô (F2 − F1 nhỏ) là khe nứt phát sáng cam–vàng vượt ngưỡng bloom,
 * trong ô là lớp vỏ nguội đen–nâu có hơi nóng toả quanh khe; xa dần hoà vào màn sương đỏ sẫm `uFog`.
 */
export const LAVA_FRAGMENT = /* glsl */ `
varying vec3 vWorld;
uniform float uTime;
uniform float uCellScale;
uniform float uFlowSpeed;
uniform float uCrackWidth;
uniform float uGlow;
uniform vec3 uCrust;
uniform vec3 uCrustWarm;
uniform vec3 uCrackDeep;
uniform vec3 uCrackHot;
uniform vec3 uFog;
uniform vec2 uFogRange;

vec2 hash22(vec2 cell) {
  vec3 mixed = fract(vec3(cell.xyx) * vec3(0.1031, 0.1030, 0.0973));
  mixed += dot(mixed, mixed.yzx + 33.33);
  return fract((mixed.xx + mixed.yz) * mixed.zy);
}

float hash12(vec2 cell) {
  return hash22(cell).x;
}

float valueNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 blend = fract(point);
  blend = blend * blend * (3.0 - 2.0 * blend);
  return mix(mix(hash12(cell), hash12(cell + vec2(1.0, 0.0)), blend.x), mix(hash12(cell + vec2(0.0, 1.0)), hash12(cell + vec2(1.0, 1.0)), blend.x), blend.y);
}

vec3 voronoi(vec2 point, float flow) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  float nearest = 8.0;
  float second = 8.0;
  float identity = 0.0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 offset = vec2(float(dx), float(dy));
      vec2 seed = hash22(cell + offset);
      vec2 site = offset + 0.5 + 0.42 * sin(flow * (0.6 + seed.yx * 0.8) + seed * ${TAU});
      float gap = length(site - local);
      if (gap < nearest) {
        second = nearest;
        nearest = gap;
        identity = seed.x;
      } else if (gap < second) {
        second = gap;
      }
    }
  }
  return vec3(nearest, second, identity);
}

float crackOf(vec3 cells, float width) {
  float edge = cells.y - cells.x;
  float soft = max(width, fwidth(edge) * 1.6);
  return 1.0 - smoothstep(0.0, soft, edge);
}

void main() {
  float flow = uTime * uFlowSpeed * ${TAU};
  vec2 plane = vWorld.xz * uCellScale;
  vec3 broad = voronoi(plane, flow);
  vec3 fine = voronoi(plane * 2.7 + 11.3, flow * 1.3);
  float broadCrack = crackOf(broad, uCrackWidth);
  float fineCrack = crackOf(fine, uCrackWidth * 0.9) * 0.4;
  float crack = max(broadCrack, fineCrack);
  float wide = max(exp(-(broad.y - broad.x) * 7.0), exp(-(fine.y - fine.x) * 9.0) * 0.6);
  float grain = valueNoise(vWorld.xz * 0.35);
  float pulse = 0.82 + 0.18 * sin(uTime * 1.3 + broad.z * ${TAU} + grain * 6.0);
  vec3 crust = mix(uCrust, uCrustWarm, grain * 0.7 + broad.z * 0.3);
  vec3 heat = uCrackDeep * wide * 0.1;
  vec3 fire = mix(uCrackDeep, uCrackHot, pow(crack, 2.5)) * crack * uGlow * pulse;
  vec3 color = crust + heat + fire;
  float distanceToEye = length(vWorld - cameraPosition);
  color = mix(color, uFog, smoothstep(uFogRange.x, uFogRange.y, distanceToEye));
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Hạt nổi lên theo thuộc tính instance (`aStart`, `aSpeed`, `aPhase`) và `uTime`, khớp `emberPose` (CPU song sinh):
 * y = đáy hộp + (điểm xuất phát + tốc độ·t) mod chiều cao hộp, x/z lắc quanh điểm xuất phát với biên độ `EMBER_SHADER.sway`. Quad hướng về camera, nửa cạnh trong `uSize`.
 */
function risingVertex(sizeOverLife: string): string {
  const source = /* glsl */ `
attribute vec3 aStart;
attribute float aSpeed;
attribute float aPhase;
uniform float uTime;
uniform vec3 uBoxMin;
uniform float uBoxHeight;
uniform vec2 uSize;
varying vec2 vCorner;
varying float vLife;
varying float vSeed;
void main() {
  float rise = mod(aStart.y - uBoxMin.y + aSpeed * uTime, uBoxHeight);
  float swayPhase = aPhase * ${TAU} + uTime * ${glslFloat(EMBER_SHADER.swayRate)};
  vec3 center = vec3(aStart.x + ${glslFloat(EMBER_SHADER.sway)} * sin(swayPhase), uBoxMin.y + rise, aStart.z + ${glslFloat(EMBER_SHADER.sway)} * cos(swayPhase));
  vLife = rise / uBoxHeight;
  vSeed = aPhase;
  vCorner = position.xy;
  vec4 mvPosition = viewMatrix * modelMatrix * vec4(center, 1.0);
  mvPosition.xy += position.xy * mix(uSize.x, uSize.y, fract(aPhase * 7.31)) * ${sizeOverLife};
  gl_Position = projectionMatrix * mvPosition;
}
`;

  return source;
}

export const EMBER_VERTEX = risingVertex("(1.0 - 0.6 * vLife)");

/** Than hồng: chấm tròn mềm trắng–vàng khi mới bay, cam rồi đỏ sẫm khi nguội, chớp theo phase, tắt dần ở cuối đời. */
export const EMBER_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec2 vCorner;
varying float vLife;
varying float vSeed;
void main() {
  float radius = length(vCorner);
  if (radius > 1.0) discard;
  float core = exp(-radius * radius * 6.0);
  float flicker = 0.7 + 0.3 * sin(uTime * (4.0 + vSeed * 6.0) + vSeed * ${TAU});
  float level = core * flicker * smoothstep(0.0, 0.05, vLife) * (1.0 - smoothstep(0.55, 1.0, vLife));
  vec3 color = mix(vec3(2.6, 1.7, 0.6), vec3(1.4, 0.32, 0.05), smoothstep(0.0, 0.7, vLife));
  gl_FragColor = vec4(color * level, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const SMOKE_VERTEX = risingVertex("(0.6 + 0.9 * vLife)");

/** Khói: đám mây tròn mềm xám nâu, đáy ửng đỏ do dung nham chiếu lên, mỏng dần ở cuối đời; `uStrength` mỏng đi theo mật độ. */
export const SMOKE_FRAGMENT = /* glsl */ `
uniform float uStrength;
varying vec2 vCorner;
varying float vLife;
varying float vSeed;
void main() {
  float radius = length(vCorner);
  if (radius > 1.0) discard;
  float body = 1.0 - smoothstep(0.15, 1.0, radius);
  float wisp = 0.65 + 0.35 * sin(atan(vCorner.y, vCorner.x) * 3.0 + vSeed * ${TAU});
  float alpha = body * wisp * smoothstep(0.0, 0.15, vLife) * (1.0 - smoothstep(0.5, 1.0, vLife)) * uStrength;
  vec3 color = mix(vec3(0.22, 0.05, 0.015), vec3(0.025, 0.02, 0.02), smoothstep(0.0, 0.45, vLife));
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
