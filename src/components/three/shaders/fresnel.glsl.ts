/** Khối kính mặt phẳng: viền sáng theo Fresnel, màu trượt violet → cyan theo pháp tuyến + thời gian. */
export const FRESNEL_VERTEX = /* glsl */ `
varying vec3 vViewPos;
varying vec3 vWorldNormal;

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * mv;
}
`;

export const FRESNEL_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec3 vViewPos;
varying vec3 vWorldNormal;

const vec3 VIOLET = vec3(0.486, 0.361, 1.0);
const vec3 CYAN = vec3(0.133, 0.827, 0.933);

void main() {
  vec3 faceNormal = normalize(cross(dFdx(vViewPos), dFdy(vViewPos)));
  float facing = abs(dot(faceNormal, normalize(-vViewPos)));
  float rim = pow(1.0 - facing, 2.6);
  float shimmer = 0.5 + 0.5 * sin(uTime * 0.4 + vWorldNormal.y * 3.0 + vWorldNormal.x * 2.0);
  vec3 tint = mix(VIOLET, CYAN, clamp(shimmer * 0.7 + rim * 0.5, 0.0, 1.0));
  float a = 0.05 + rim * 0.75;
  gl_FragColor = vec4(tint * (0.35 + rim * 1.2), a);
}
`;
