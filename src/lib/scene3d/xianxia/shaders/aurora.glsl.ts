export const AURORA_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * Cực quang: ba lớp rèm đứng, mỗi lớp có chân rèm uốn theo nhiễu, tia dọc nhấp nháy, sáng gắt ở chân rồi tan dần lên cao.
 * Màu đi từ lục ở chân qua lam ngọc tới tím trên cao. `uv.x` chạy dọc cung trời, `uv.y` từ chân (0) đến đỉnh rèm (1). Cộng màu, không ghi độ sâu.
 */
export const AURORA_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uStrength;
varying vec2 vUv;

const vec3 AURORA_GREEN = vec3(0.10, 1.00, 0.48);
const vec3 AURORA_TEAL = vec3(0.06, 0.78, 0.86);
const vec3 AURORA_VIOLET = vec3(0.16, 0.42, 1.00);
const vec3 AURORA_PINK = vec3(0.40, 0.55, 1.00);

float auroraHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}

float auroraNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  vec2 eased = local * local * (3.0 - 2.0 * local);
  return mix(mix(auroraHash(cell), auroraHash(cell + vec2(1.0, 0.0)), eased.x), mix(auroraHash(cell + vec2(0.0, 1.0)), auroraHash(cell + vec2(1.0, 1.0)), eased.x), eased.y);
}

vec3 curtain(float along, float height, float seed, float speed) {
  float fold = auroraNoise(vec2(along * 4.0 + seed, uTime * 0.045 * speed)) * 0.6 + auroraNoise(vec2(along * 11.0 - seed, uTime * 0.08 * speed)) * 0.25;
  float base = 0.03 + fold * 0.95;
  float above = height - base;
  float gap = 0.15 + 0.85 * smoothstep(0.3, 0.7, auroraNoise(vec2(along * 3.2 + seed * 2.0, seed)));
  float body = smoothstep(0.0, 0.09, above) * exp(-above * 2.6) * gap;
  float rays = 0.25 + 0.75 * pow(auroraNoise(vec2(along * 70.0 + seed * 5.0, uTime * 0.12 * speed)), 1.4);
  float shimmer = 0.78 + 0.22 * sin(uTime * 0.9 * speed + along * 40.0 + seed * 3.0);
  float climb = clamp(above * 2.4, 0.0, 1.0);
  vec3 color = mix(AURORA_GREEN, AURORA_TEAL, smoothstep(0.0, 0.45, climb));
  color = mix(color, AURORA_VIOLET, smoothstep(0.35, 0.9, climb));
  color = mix(color, AURORA_PINK, smoothstep(0.8, 1.0, climb) * 0.5);
  return color * body * rays * shimmer;
}

void main() {
  float edge = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
  float ceiling = smoothstep(1.0, 0.7, vUv.y);
  vec3 color = curtain(vUv.x, vUv.y, 1.0, 1.0) * 1.0 + curtain(vUv.x * 1.3 + 0.4, vUv.y, 7.0, 0.7) * 0.7 + curtain(vUv.x * 0.8 - 0.2, vUv.y * 1.1, 13.0, 1.3) * 0.5;
  gl_FragColor = vec4(color * edge * ceiling * uStrength, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
