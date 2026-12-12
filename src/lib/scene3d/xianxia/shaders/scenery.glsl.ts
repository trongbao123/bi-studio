export const MOUNTAIN_VERTEX = /* glsl */ `
varying float vHeight;
varying vec3 vWorld;
void main() {
  vHeight = uv.y;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/** Dãy núi xa: gradient từ sương chân núi lên màu đỉnh, vân đá và tầng nhiễu theo góc, ánh trăng viền nhẹ ở đỉnh. */
export const MOUNTAIN_FRAGMENT = /* glsl */ `
uniform vec3 uHaze;
uniform vec3 uPeak;
uniform vec3 uRim;
varying float vHeight;
varying vec3 vWorld;
float ridgeHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}

float ridgeNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  vec2 eased = local * local * (3.0 - 2.0 * local);
  return mix(mix(ridgeHash(cell), ridgeHash(cell + vec2(1.0, 0.0)), eased.x), mix(ridgeHash(cell + vec2(0.0, 1.0)), ridgeHash(cell + vec2(1.0, 1.0)), eased.x), eased.y);
}

void main() {
  float lift = smoothstep(0.0, 1.0, vHeight);
  vec3 color = mix(uHaze, uPeak, pow(lift, 0.8));
  float angle = atan(vWorld.x, -vWorld.z);
  float crags = 0.6 * ridgeNoise(vec2(angle * 140.0, vHeight * 14.0)) + 0.4 * ridgeNoise(vec2(angle * 420.0, vHeight * 40.0));
  float strata = 0.5 + 0.5 * sin(vHeight * 60.0 + ridgeNoise(vec2(angle * 90.0, 3.0)) * 6.0);
  color *= 0.7 + 0.5 * crags + 0.08 * strata * (1.0 - lift);
  color += uRim * pow(smoothstep(0.82, 1.0, vHeight), 2.0);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
