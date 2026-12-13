import { glslVec3 } from "@/lib/scene3d/xianxia/shaders/sky-palette";

const NOISE = /* glsl */ `
float fogHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(41.7, 289.3))) * 43758.5453);
}

float fogNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  vec2 eased = local * local * (3.0 - 2.0 * local);
  return mix(mix(fogHash(cell), fogHash(cell + vec2(1.0, 0.0)), eased.x), mix(fogHash(cell + vec2(0.0, 1.0)), fogHash(cell + vec2(1.0, 1.0)), eased.x), eased.y);
}

float fogFbm(vec2 point) {
  return 0.5 * fogNoise(point) + 0.3 * fogNoise(point * 2.07 + 5.0) + 0.2 * fogNoise(point * 4.3 + 11.0);
}
`;

export const LAKE_MIST_VERTEX = /* glsl */ `
varying vec3 vWorldMist;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldMist = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/**
 * Sương sát hồ: nhiễu fbm trôi chậm, nhạt dần khi lại gần camera (tránh vệt cắt cạnh đảo) và khi quá xa, màu lam ngọc sáng ở phía trăng.
 */
export const LAKE_MIST_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uStrength;
varying vec3 vWorldMist;
${NOISE}
void main() {
  float distanceToCamera = length(vWorldMist - cameraPosition);
  float shape = fogFbm(vWorldMist.xz * 0.018 + vec2(uTime * 0.02, -uTime * 0.012));
  float wisps = smoothstep(0.38, 0.78, shape);
  float nearFade = smoothstep(14.0, 70.0, distanceToCamera);
  float farFade = 1.0 - smoothstep(320.0, 620.0, distanceToCamera);
  float alpha = wisps * nearFade * farFade * 0.32 * uStrength;
  vec3 color = mix(vec3(0.20, 0.34, 0.52), vec3(0.42, 0.62, 0.78), wisps);
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const MOON_RAYS_VERTEX = /* glsl */ `
attribute vec3 aRay;
varying vec3 vRay;
varying float vRadius;
void main() {
  vRay = aRay;
  vRadius = length(position.xy);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const MOON_RAYS_DEFAULT_TINT = "vec3(0.62, 0.74, 1.0)";

function moonRaysFragment(tint: string): string {
  return /* glsl */ `
uniform float uTime;
varying vec3 vRay;
varying float vRadius;
void main() {
  float across = 1.0 - abs(vRay.x * 2.0 - 1.0);
  float along = exp(-vRadius * 0.011);
  float shimmer = 0.7 + 0.3 * sin(uTime * 0.35 + vRay.z * 40.0);
  float level = across * across * along * vRay.y * shimmer * 0.7;
  gl_FragColor = vec4(${tint} * level, level);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
}

/** Tia sáng: tam giác mảnh, mờ về hai mép và về xa tâm trăng, lấp lánh chậm theo pha riêng. */
export const MOON_RAYS_FRAGMENT = moonRaysFragment(MOON_RAYS_DEFAULT_TINT);

/** Tia sáng như `MOON_RAYS_FRAGMENT` nhưng tô màu `color` (không gian tuyến tính) thay vì xanh trăng. */
export function moonRaysFragmentFor(color: readonly [number, number, number]): string {
  return moonRaysFragment(glslVec3(color));
}
