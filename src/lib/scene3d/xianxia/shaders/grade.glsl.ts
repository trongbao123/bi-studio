/**
 * Chỉnh màu điện ảnh trước bước tone mapping: vùng tối đẩy sang xanh ngọc (không đen bệt), highlight ngả ấm,
 * tương phản mềm quanh xám trung tính, bão hoà nhẹ và tối rìa khung rất khẽ. `uHaze` > 0 làm lệch UV mẫu theo nhiễu
 * (sóng nhiệt, mạnh ở đáy khung); `uHaze` = 0 thì UV không đổi.
 */
export const GRADE_FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec3 uShadowTint;
uniform vec3 uHighlightTint;
uniform float uContrast;
uniform float uSaturation;
uniform float uVignette;
uniform float uHaze;
uniform float uTime;
varying vec2 vUv;

const float MID_GREY = 0.2;

void main() {
  vec2 wobble = vec2(sin(vUv.y * 90.0 + uTime * 2.3 + vUv.x * 7.0), cos(vUv.x * 60.0 + uTime * 1.7 + vUv.y * 11.0));
  vec2 sampleUv = vUv + wobble * uHaze * (1.0 - vUv.y);
  vec4 source = texture2D(tDiffuse, sampleUv);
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
