/** Hạt phát sáng cộng dồn (additive). aKind 0 = hạt tự do, 1 = điểm lưới sàn (trôi theo z). Sương mù theo độ sâu. */
export const PARTICLE_VERTEX = /* glsl */ `
attribute vec4 aSeed;
attribute float aKind;
uniform float uTime;
uniform float uPx;
uniform float uSize;
uniform float uFog;
uniform float uDrift;
uniform float uFloorSpan;
varying vec3 vColor;
varying float vAlpha;

const vec3 VIOLET = vec3(0.486, 0.361, 1.0);
const vec3 CYAN = vec3(0.133, 0.827, 0.933);

void main() {
  vec3 p = position;
  float fade = 1.0;
  if (aKind > 0.5) {
    p.z = mod(p.z + uTime * uDrift + uFloorSpan * 0.5, uFloorSpan) - uFloorSpan * 0.5;
    fade = smoothstep(-uFloorSpan * 0.5, -uFloorSpan * 0.15, p.z) * 1.0;
  } else {
    p.y += sin(uTime * 0.2 + aSeed.y * 6.2831) * 0.18;
    p.x += cos(uTime * 0.15 + aSeed.x * 6.2831) * 0.12;
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(uSize * uPx * (0.5 + aSeed.z) * (1.0 + aKind * 0.9) * (9.0 / depth), 26.0 * uPx);
  float twinkle = 0.65 + 0.35 * sin(uTime * (0.4 + aSeed.x) + aSeed.y * 40.0);
  vColor = mix(VIOLET, CYAN, aSeed.w);
  vAlpha = exp(-depth * uFog) * twinkle * fade;
}
`;

export const PARTICLE_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;

void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float glow = pow(clamp(1.0 - d, 0.0, 1.0), 2.2);
  float core = smoothstep(0.35, 0.0, d);
  float a = (glow * 0.8 + core * 0.6) * vAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor * (0.8 + core * 0.7), a);
}
`;
