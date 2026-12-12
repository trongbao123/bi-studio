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

/** Dãy núi xa: gradient từ sương chân núi lên màu đỉnh, ánh trăng viền nhẹ ở đỉnh. */
export const MOUNTAIN_FRAGMENT = /* glsl */ `
uniform vec3 uHaze;
uniform vec3 uPeak;
uniform vec3 uRim;
varying float vHeight;
varying vec3 vWorld;
void main() {
  float lift = smoothstep(0.0, 1.0, vHeight);
  vec3 color = mix(uHaze, uPeak, pow(lift, 0.8));
  color += uRim * pow(smoothstep(0.82, 1.0, vHeight), 2.0);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
