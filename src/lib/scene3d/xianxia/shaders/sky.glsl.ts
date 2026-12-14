import { glslVec3, SKY_PALETTE, type SkyPalette } from "@/lib/scene3d/xianxia/shaders/sky-palette";

/**
 * Màu trời theo hướng nhìn, dùng chung cho vòm trời và mặt nước phản chiếu: gradient chàm → lam ngọc → xanh ngọc ở chân trời (`SKY_PALETTE`),
 * quầng trăng, sao nhỏ. `discAmount` > 0 vẽ thêm đĩa trăng (nước phản chiếu đĩa; vòm trời dùng mô hình trăng thật).
 */
export function skyColorFunction(palette: SkyPalette): string {
  return /* glsl */ `
uniform vec3 uMoonDir;

const vec3 SKY_ZENITH = ${glslVec3(palette.zenith)};
const vec3 SKY_MID = ${glslVec3(palette.mid)};
const vec3 SKY_LOW = ${glslVec3(palette.low)};
const vec3 SKY_HORIZON = ${glslVec3(palette.horizon)};
const vec3 MOON_TINT = vec3(0.62, 0.78, 1.0);
const float MOON_ANGULAR_COS = 0.99225;

float skyHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}

float starField(vec3 dir) {
  vec2 sphere = vec2(atan(dir.z, dir.x) * 0.159155 + 0.5, asin(clamp(dir.y, -1.0, 1.0)) * 0.318310 + 0.5);
  vec2 scaled = sphere * vec2(900.0, 360.0);
  vec2 cell = floor(scaled);
  vec2 local = fract(scaled) - 0.5;
  float roll = skyHash(cell);
  float size = 0.06 + 0.12 * skyHash(cell + 17.0);
  float twinkle = 0.7 + 0.3 * sin(roll * 40.0);
  return step(0.965, roll) * smoothstep(size, 0.0, length(local)) * twinkle;
}

vec3 skyColor(vec3 dir, float discAmount) {
  float rise = clamp(dir.y, 0.0, 1.0);
  vec3 color = mix(SKY_HORIZON, SKY_LOW, smoothstep(0.0, 0.07, rise));
  color = mix(color, SKY_MID, smoothstep(0.05, 0.38, rise));
  color = mix(color, SKY_ZENITH, smoothstep(0.3, 0.95, rise));
  float toMoon = max(dot(dir, uMoonDir), 0.0);
  float halo = pow(toMoon, 14.0) * 0.07 + pow(toMoon, 80.0) * 0.16 + pow(toMoon, 600.0) * 0.5;
  color += MOON_TINT * halo;
  color += vec3(0.8, 0.85, 1.0) * starField(dir) * smoothstep(0.08, 0.4, rise) * 1.4;
  float disc = smoothstep(MOON_ANGULAR_COS - 0.0012, MOON_ANGULAR_COS + 0.0006, toMoon);
  return color + vec3(1.15, 1.2, 1.45) * disc * discAmount;
}
`;
}

export const SKY_COLOR_FUNCTION = skyColorFunction(SKY_PALETTE);

export const SKY_VERTEX = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = position;
  vec4 clip = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
  gl_Position = clip.xyww;
}
`;

/** Vòm trời theo bảng màu `palette`: nửa trên là trời, nửa dưới là ảnh lật tối đi (nền mặt nước ở xa). */
export function skyFragment(palette: SkyPalette): string {
  return /* glsl */ `
varying vec3 vDirection;
${skyColorFunction(palette)}
void main() {
  vec3 dir = normalize(vDirection);
  float below = step(dir.y, 0.0);
  vec3 mirrored = vec3(dir.x, abs(dir.y), dir.z);
  vec3 color = skyColor(mirrored, 0.0);
  color *= mix(1.0, 0.34, below * smoothstep(0.0, 0.12, -dir.y));
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
}

export const SKY_FRAGMENT = skyFragment(SKY_PALETTE);

export const MOON_VERTEX = /* glsl */ `
varying vec3 vLocal;
varying vec3 vNormalView;
void main() {
  vLocal = normalize(position);
  vNormalView = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** Đĩa trăng tròn có biển tối và miệng hố theo nhiễu 3D trên mặt cầu; hơi tối dần về rìa. */
export const MOON_FRAGMENT = /* glsl */ `
varying vec3 vLocal;
varying vec3 vNormalView;

float hash31(vec3 cell) {
  return fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

float noise3(vec3 point) {
  vec3 cell = floor(point);
  vec3 local = fract(point);
  vec3 eased = local * local * (3.0 - 2.0 * local);
  float x00 = mix(hash31(cell), hash31(cell + vec3(1.0, 0.0, 0.0)), eased.x);
  float x10 = mix(hash31(cell + vec3(0.0, 1.0, 0.0)), hash31(cell + vec3(1.0, 1.0, 0.0)), eased.x);
  float x01 = mix(hash31(cell + vec3(0.0, 0.0, 1.0)), hash31(cell + vec3(1.0, 0.0, 1.0)), eased.x);
  float x11 = mix(hash31(cell + vec3(0.0, 1.0, 1.0)), hash31(cell + vec3(1.0, 1.0, 1.0)), eased.x);
  return mix(mix(x00, x10, eased.y), mix(x01, x11, eased.y), eased.z);
}

float fbm3(vec3 point) {
  float sum = 0.0;
  float amplitude = 0.5;
  for (int octave = 0; octave < 5; octave++) {
    sum += amplitude * noise3(point);
    point *= 2.07;
    amplitude *= 0.5;
  }
  return sum;
}

void main() {
  vec3 surface = vLocal * 2.6;
  float maria = smoothstep(0.46, 0.62, fbm3(surface + 3.0));
  float craters = smoothstep(0.55, 0.85, fbm3(surface * 4.0));
  vec3 bright = vec3(0.90, 0.92, 0.98);
  vec3 dark = vec3(0.50, 0.55, 0.72);
  vec3 color = mix(bright, dark, maria * 0.75) - craters * 0.10;
  float facing = clamp(dot(normalize(vNormalView), vec3(0.0, 0.0, 1.0)), 0.0, 1.0);
  color *= 0.78 + 0.34 * pow(facing, 0.5);
  gl_FragColor = vec4(color * 0.92, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const STAR_VERTEX = /* glsl */ `
attribute vec3 aStar;
uniform float uPixelScale;
varying float vPhase;
varying float vBright;
void main() {
  vPhase = aStar.y;
  vBright = aStar.z;
  gl_PointSize = aStar.x * uPixelScale;
  vec4 clip = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
  gl_Position = clip.xyww;
}
`;

/** Sao lớn toả quầng: chấm mềm, nhấp nháy theo pha riêng, độ sáng HDR để sao sáng nhất chạm bloom. */
export const STAR_FRAGMENT = /* glsl */ `
uniform float uTime;
varying float vPhase;
varying float vBright;
void main() {
  float radius = length(gl_PointCoord - 0.5) * 2.0;
  if (radius > 1.0) discard;
  float twinkle = 0.65 + 0.35 * sin(uTime * (0.8 + vPhase * 2.2) + vPhase * 60.0);
  float core = exp(-radius * radius * 9.0);
  vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.92, 0.8), fract(vPhase * 7.0));
  gl_FragColor = vec4(tint * core * twinkle * vBright, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
