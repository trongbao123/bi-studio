import { SKY_COLOR_FUNCTION } from "@/lib/scene3d/xianxia/shaders/sky.glsl";

export const WATER_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/**
 * Mặt hồ: pháp tuyến từ tổng sóng sin nhiều hướng (độ sâu sóng `uDetail` 0..1), phản chiếu trời + đĩa trăng theo pháp tuyến đó,
 * Fresnel trộn màu nước sâu, vệt sáng ấm dưới chân tháp (`uGlow`), lấp lánh dọc vệt trăng. Bán trong suốt để thấy bản lật của tháp bên dưới.
 */
export const WATER_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uDetail;
uniform vec3 uGlow;
uniform float uGlowRadius;
varying vec3 vWorld;
${SKY_COLOR_FUNCTION}

const vec3 DEEP_WATER = vec3(0.004, 0.032, 0.058);
const vec3 SHALLOW_WATER = vec3(0.012, 0.085, 0.12);
const vec3 MOUNTAIN_REFLECTION = vec3(0.025, 0.03, 0.11);
const vec3 LANTERN_LIGHT = vec3(1.0, 0.50, 0.14);

vec2 waveSlope(vec2 point, float time) {
  vec2 slope = vec2(0.0);
  vec2 directions[5] = vec2[5](vec2(0.92, 0.38), vec2(-0.55, 0.83), vec2(0.18, -0.98), vec2(-0.87, -0.49), vec2(0.64, -0.77));
  float frequencies[5] = float[5](0.21, 0.37, 0.61, 1.05, 1.7);
  float amplitudes[5] = float[5](0.55, 0.34, 0.2, 0.11, 0.06);
  int count = 2 + int(floor(uDetail * 3.0 + 0.5));
  for (int wave = 0; wave < 5; wave++) {
    if (wave >= count) break;
    float phase = dot(directions[wave], point) * frequencies[wave] + time * (0.5 + 0.35 * float(wave));
    slope += directions[wave] * (cos(phase) * amplitudes[wave] * frequencies[wave]);
  }
  return slope;
}

void main() {
  vec3 toSurface = vWorld - cameraPosition;
  float distanceToCamera = length(toSurface);
  vec3 view = toSurface / distanceToCamera;
  float calm = 1.0 / (1.0 + distanceToCamera * 0.012);
  vec2 slope = waveSlope(vWorld.xz, uTime) * (0.16 + 0.5 * calm);
  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 reflected = reflect(view, normal);
  reflected.y = abs(reflected.y);
  vec3 sky = skyColor(reflected, 1.0);
  float towardMoon = max(dot(normalize(reflected.xz), normalize(uMoonDir.xz)), 0.0);
  float ridge = (1.0 - smoothstep(0.012, 0.085, reflected.y)) * (1.0 - 0.85 * pow(towardMoon, 10.0));
  sky = mix(sky, MOUNTAIN_REFLECTION, ridge * 0.9);
  float facing = clamp(dot(normal, -view), 0.0, 1.0);
  float fresnel = 0.06 + 0.94 * pow(1.0 - facing, 4.0);
  vec3 body = mix(DEEP_WATER, SHALLOW_WATER, calm * 0.6);
  vec3 color = mix(body, sky, clamp(fresnel * 0.9 + 0.04, 0.0, 1.0));
  float toGlow = length(vWorld.xz - uGlow.xz) / uGlowRadius;
  float ripple = 0.55 + 0.45 * sin(vWorld.x * 0.9 + vWorld.z * 1.3 + uTime * 1.6 + slope.x * 9.0);
  color += LANTERN_LIGHT * exp(-toGlow * toGlow) * uGlow.y * (0.4 + 0.6 * ripple);
  float glitter = pow(max(dot(reflected, uMoonDir), 0.0), 900.0) * (0.6 + 0.4 * ripple);
  color += vec3(1.0, 1.0, 1.15) * glitter * 4.0;
  float alpha = clamp(0.52 + 0.4 * fresnel, 0.0, 0.94);
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const MIRROR_VERTEX = /* glsl */ `
varying vec3 vWorldMirror;
varying vec3 vTint;
uniform vec3 uTint;
uniform float uTime;
void main() {
  vec4 local = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    local = instanceMatrix * local;
  #endif
  vec4 world = modelMatrix * local;
  world.x += 0.45 * sin(world.y * 1.9 + uTime * 1.5) + 0.2 * sin(world.y * 4.3 - uTime * 2.3);
  vWorldMirror = world.xyz;
  vTint = uTint;
  #ifdef USE_COLOR
    vTint *= color;
  #endif
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/**
 * Bản lật của công trình dưới mặt hồ: mờ dần theo độ sâu, vỡ thành vệt ngang theo nhiễu chuyển động để giống sóng gợn,
 * `ALPHA_SCALE` điều độ đậm (phần thân tối che nền nước, phần phát sáng cộng thêm).
 */
export const MIRROR_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uStrength;
varying vec3 vWorldMirror;
varying vec3 vTint;

float rippleHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(41.3, 289.1))) * 43758.5453);
}

float rippleNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  vec2 eased = local * local * (3.0 - 2.0 * local);
  return mix(mix(rippleHash(cell), rippleHash(cell + vec2(1.0, 0.0)), eased.x), mix(rippleHash(cell + vec2(0.0, 1.0)), rippleHash(cell + vec2(1.0, 1.0)), eased.x), eased.y);
}

void main() {
  float depth = max(-vWorldMirror.y, 0.0);
  float fade = exp(-depth * 0.012);
  float streak = rippleNoise(vec2(vWorldMirror.x * 0.55 + sin(vWorldMirror.y * 1.7 + uTime * 0.8) * 0.4, vWorldMirror.y * 3.2 + uTime * 0.5));
  float breakup = smoothstep(0.05, 0.55, streak);
  float bands = 0.72 + 0.28 * sin(vWorldMirror.y * 7.0 - uTime * 2.2 + vWorldMirror.x * 0.9);
  float amount = fade * breakup * bands * uStrength;
  gl_FragColor = vec4(vTint, amount);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
