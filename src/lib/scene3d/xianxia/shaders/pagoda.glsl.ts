/** Cửa sổ tháp: khung gỗ tối, song dọc và thanh ngang che ánh đèn vàng cam; độ sáng lệch nhẹ theo từng ô cửa. */
export const WINDOW_VERTEX = /* glsl */ `
varying vec2 vUv;
varying float vTone;
void main() {
  vUv = uv;
  vec3 center = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vTone = 0.75 + 0.5 * fract(sin(dot(center, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

export const WINDOW_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
varying vec2 vUv;
varying float vTone;
void main() {
  float bars = smoothstep(0.40, 0.5, abs(fract(vUv.x * 3.0) - 0.5));
  float rail = smoothstep(0.46, 0.5, abs(vUv.y - 0.5));
  vec2 edge = abs(vUv * 2.0 - 1.0);
  float frame = step(0.88, max(edge.x, edge.y * 0.95));
  vec3 lit = uColor * vTone * mix(1.15, 0.7, vUv.y);
  vec3 color = lit * (1.0 - 0.9 * max(bars, rail));
  color = mix(color, vec3(0.02, 0.008, 0.006), frame);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
