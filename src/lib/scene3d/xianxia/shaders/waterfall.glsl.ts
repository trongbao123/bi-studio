export const WATERFALL_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * Thác nước từ đảo lơ lửng: dải đứng mảnh, vệt trắng xanh chảy xuống theo `uTime`, hẹp dần ở giữa dải, nhạt dần về chân thác (nơi có hơi nước).
 * `uv.y` = 1 ở đỉnh thác. Cộng màu.
 */
export const WATERFALL_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec2 vUv;

float fallHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(63.7, 191.3))) * 43758.5453);
}

float fallNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  vec2 eased = local * local * (3.0 - 2.0 * local);
  return mix(mix(fallHash(cell), fallHash(cell + vec2(1.0, 0.0)), eased.x), mix(fallHash(cell + vec2(0.0, 1.0)), fallHash(cell + vec2(1.0, 1.0)), eased.x), eased.y);
}

void main() {
  float across = abs(vUv.x - 0.5) * 2.0;
  float body = 1.0 - smoothstep(0.35, 1.0, across);
  float flow = uTime * 1.6;
  float streak = fallNoise(vec2(vUv.x * 9.0, vUv.y * 22.0 + flow)) * 0.6 + fallNoise(vec2(vUv.x * 26.0, vUv.y * 60.0 + flow * 1.7)) * 0.4;
  float fade = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
  float level = body * (0.25 + 0.9 * streak) * fade;
  vec3 color = mix(vec3(0.45, 0.8, 1.0), vec3(0.9, 0.97, 1.0), streak);
  gl_FragColor = vec4(color * level * 0.85, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
