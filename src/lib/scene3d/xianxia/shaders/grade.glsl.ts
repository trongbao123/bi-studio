/**
 * Chỉnh màu điện ảnh trước bước tone mapping: vùng tối đẩy sang xanh ngọc (không đen bệt), highlight ngả ấm,
 * tương phản mềm quanh xám trung tính, bão hoà nhẹ và tối rìa khung rất khẽ.
 */
export const GRADE_FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec3 uShadowTint;
uniform vec3 uHighlightTint;
uniform float uContrast;
uniform float uSaturation;
uniform float uVignette;
varying vec2 vUv;

const float MID_GREY = 0.2;

void main() {
  vec4 source = texture2D(tDiffuse, vUv);
  vec3 color = source.rgb;
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float shadowMask = 1.0 - smoothstep(0.0, 0.5, luma);
  float highlightMask = smoothstep(0.4, 1.6, luma);
  color += uShadowTint * shadowMask;
  color *= mix(vec3(1.0), uHighlightTint, highlightMask);
  float graded = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(graded), color, uSaturation);
  color = MID_GREY * pow(max(color, vec3(0.0)) / MID_GREY, vec3(uContrast));
  vec2 centered = vUv - 0.5;
  color *= 1.0 - uVignette * smoothstep(0.25, 0.85, length(centered * vec2(1.0, 0.8)));
  gl_FragColor = vec4(color, source.a);
}
`;

export const GRADE_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
