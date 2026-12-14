import { SKY_VERTEX } from "@/lib/scene3d/xianxia/shaders/sky.glsl";

export const DAWN_SKY_VERTEX = SKY_VERTEX;

/**
 * Vòm trời bình minh theo hướng nhìn: xanh lam nhạt dần về kem đào ở chân trời, chân trời cam rực dần về phía mặt trời `uSunDir`,
 * quầng nắng và đĩa mặt trời HDR (chạm bloom). Nửa dưới chân trời là màu bóng mây `uBelow`.
 */
export const DAWN_SKY_FRAGMENT = /* glsl */ `
varying vec3 vDirection;
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uLow;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform vec3 uBelow;
uniform vec3 uSunDir;

const float SUN_DISC_COS = 0.99955;

void main() {
  vec3 dir = normalize(vDirection);
  float rise = clamp(dir.y, 0.0, 1.0);
  float toSun = max(dot(dir, uSunDir), 0.0);
  float along = max(dot(normalize(dir.xz + vec2(1e-5)), normalize(uSunDir.xz)), 0.0);
  vec3 horizon = mix(uHorizon, uGlow, pow(along, 3.0));
  vec3 color = mix(horizon, uLow, smoothstep(0.0, 0.08, rise));
  color = mix(color, uMid, smoothstep(0.04, 0.3, rise));
  color = mix(color, uZenith, smoothstep(0.3, 0.95, rise));
  color += uGlow * (pow(toSun, 14.0) * 0.14 + pow(toSun, 90.0) * 0.55);
  float disc = smoothstep(SUN_DISC_COS - 0.00025, SUN_DISC_COS + 0.0001, toSun);
  color += vec3(3.2, 2.3, 1.3) * disc;
  color = mix(color, uBelow, smoothstep(0.0, 0.1, -dir.y));
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
