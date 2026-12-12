export const MIST_VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldMist;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldMist = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/**
 * Dải sương ngang quanh cảnh: độ đục cao nhất ở khoảng dưới của dải (uv.y ≈ 0.3) rồi tan lên trên, vón thành mảng theo nhiễu trôi chậm.
 * Đặt giữa các lớp núi để mỗi lớp xa nhạt hơn lớp gần.
 */
export const MIST_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vWorldMist;

float mistHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(91.7, 217.3))) * 43758.5453);
}

float mistNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  vec2 eased = local * local * (3.0 - 2.0 * local);
  return mix(mix(mistHash(cell), mistHash(cell + vec2(1.0, 0.0)), eased.x), mix(mistHash(cell + vec2(0.0, 1.0)), mistHash(cell + vec2(1.0, 1.0)), eased.x), eased.y);
}

void main() {
  float angle = atan(vWorldMist.x, -vWorldMist.z);
  float patches = 0.55 * mistNoise(vec2(angle * 7.0 + uTime * 0.012, vUv.y * 3.0)) + 0.45 * mistNoise(vec2(angle * 19.0 - uTime * 0.02, vUv.y * 6.0 + 4.0));
  float profile = smoothstep(0.0, 0.3, vUv.y) * (1.0 - smoothstep(0.3, 1.0, vUv.y));
  float alpha = profile * (0.35 + 0.75 * patches) * uOpacity;
  gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
