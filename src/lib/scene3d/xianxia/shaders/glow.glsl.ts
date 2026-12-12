/** Quầng sáng luôn quay mặt về camera: tâm lấy từ `instanceMatrix`, cỡ thế giới trong `aTint.w`, màu HDR trong `aTint.rgb`. */
export const GLOW_VERTEX = /* glsl */ `
attribute vec4 aTint;
varying vec2 vCorner;
varying vec3 vColor;
varying float vFlicker;
uniform float uTime;
void main() {
  vec3 center = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float seed = fract(sin(dot(center, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  vFlicker = 0.82 + 0.18 * sin(uTime * (1.3 + seed * 2.1) + seed * 40.0);
  vCorner = position.xy;
  vColor = aTint.rgb;
  vec4 view = modelViewMatrix * vec4(center, 1.0);
  view.xy += position.xy * aTint.w;
  gl_Position = projectionMatrix * view;
}
`;

export const GLOW_FRAGMENT = /* glsl */ `
varying vec2 vCorner;
varying vec3 vColor;
varying float vFlicker;
void main() {
  float radius = length(vCorner);
  if (radius > 1.0) discard;
  float core = exp(-radius * radius * 14.0);
  float halo = exp(-radius * 4.2) * 0.42 * (1.0 - radius);
  float level = (core + halo) * vFlicker;
  gl_FragColor = vec4(vColor, level);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
