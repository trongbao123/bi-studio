/**
 * Puff mây: quad quay về camera ngay trong vertex shader, vị trí = offset bảng + trôi chậm theo `uTime` (thuần t).
 * Puff sát camera nhỏ dần về 0 (quad suy biến, không raster) để không tốn fill-rate.
 * Cần define: PUFF_FADE_NEAR, PUFF_FADE_FAR, PUFF_DRIFT.
 */
export const CLOUD_PUFF_VERTEX = /* glsl */ `
attribute vec3 aOffset;
attribute float aSize;
attribute float aPhase;
uniform float uTime;
uniform vec3 uKeyLight;
varying vec2 vCorner;
varying float vFade;
varying float vPhase;
varying vec3 vKeyView;
#include <fog_pars_vertex>
void main() {
  vec3 drift = vec3(sin(uTime * 0.17 + aPhase * 6.2832), 0.5 * cos(uTime * 0.13 + aPhase * 12.5664), sin(uTime * 0.11 + aPhase * 9.4248)) * PUFF_DRIFT;
  vec4 mvPosition = modelViewMatrix * vec4(aOffset + drift, 1.0);
  float fade = smoothstep(PUFF_FADE_NEAR, PUFF_FADE_FAR, length(mvPosition.xyz));
  float live = step(0.0001, fade);
  mvPosition.xy += position.xy * aSize * live;
  vCorner = position.xy * 2.0;
  vFade = fade;
  vPhase = aPhase;
  vKeyView = normalize((viewMatrix * vec4(uKeyLight, 0.0)).xyz);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

/**
 * Puff có khối: hình cầu mềm (độ cao theo bán kính) nhân mật độ noise; sáng tối theo hướng đèn chính trong hệ camera,
 * mép phía đèn có viền sáng `uVeilRim`, phía khuất đèn tối theo `uVeil`; mật độ noise phía đèn dày hơn thì tối thêm (đổ bóng giả).
 * Màu chặn ở `CLOUD_COLOR_CEILING` (dưới ngưỡng bloom). Cần define: PUFF_PEAK_ALPHA, CLOUD_COLOR_CEILING.
 */
export const CLOUD_PUFF_FRAGMENT = /* glsl */ `
uniform sampler2D uPuff;
uniform vec3 uVeil;
uniform vec3 uVeilRim;
uniform float uBankOpacity;
varying vec2 vCorner;
varying float vFade;
varying float vPhase;
varying vec3 vKeyView;
#include <fog_pars_fragment>
void main() {
  float radius2 = dot(vCorner, vCorner);
  if (radius2 >= 1.0) discard;
  float body = sqrt(1.0 - radius2);
  vec2 uv = vCorner * 0.22 + vec2(vPhase * 7.3, vPhase * 3.1);
  float density = texture2D(uPuff, uv).r;
  float lightSide = texture2D(uPuff, uv + vKeyView.xy * 0.07).r;
  float alpha = smoothstep(0.1, 0.8, body * (0.5 + 0.9 * density)) * PUFF_PEAK_ALPHA * vFade * uBankOpacity;
  float facing = dot(normalize(vec3(vCorner, body)), vKeyView);
  float shade = clamp(0.5 + 0.5 * facing + (density - lightSide) * 1.4, 0.0, 1.0);
  float rim = smoothstep(0.15, 0.95, facing) * (1.0 - 0.7 * body);
  vec3 color = mix(uVeil * 0.4, uVeil * 1.25, shade) + uVeilRim * rim * (0.6 + 0.8 * density);
  gl_FragColor = vec4(min(color, vec3(CLOUD_COLOR_CEILING)), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** Lõi cầu (BackSide): hướng nhìn thế giới của từng điểm ảnh lấy mẫu noise nên khi camera ở trong, lõi đứng yên theo thế giới, không trượt theo màn hình. */
export const CLOUD_CORE_VERTEX = /* glsl */ `
varying vec3 vViewDirection;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vViewDirection = world.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/**
 * Lõi: hai tầng noise theo hướng nhìn, tối ở thân, sáng bạc ở phía đèn chính `uKeyLight`; độ đục `uCoreOpacity`.
 * Cần define: CLOUD_COLOR_CEILING.
 */
export const CLOUD_CORE_FRAGMENT = /* glsl */ `
uniform sampler2D uPuff;
uniform vec3 uVeil;
uniform vec3 uVeilRim;
uniform vec3 uKeyLight;
uniform float uTime;
uniform float uCoreOpacity;
varying vec3 vViewDirection;
void main() {
  vec3 direction = normalize(vViewDirection);
  vec2 sphere = vec2(atan(direction.z, direction.x) * 0.159155 + 0.5, asin(clamp(direction.y, -1.0, 1.0)) * 0.31831 + 0.5);
  float broad = texture2D(uPuff, vec2(sphere.x * 2.0 + uTime * 0.01, sphere.y)).r;
  float fine = texture2D(uPuff, vec2(sphere.x * 6.0 - uTime * 0.02, sphere.y * 3.0 + 0.37)).r;
  float density = 0.6 * broad + 0.4 * fine;
  float towardLight = dot(direction, uKeyLight);
  vec3 color = mix(uVeil * 0.3, uVeil * 1.1, smoothstep(0.3, 0.7, density));
  color += uVeilRim * smoothstep(0.75, 1.0, towardLight) * smoothstep(0.4, 0.75, density) * 0.55;
  gl_FragColor = vec4(min(color, vec3(CLOUD_COLOR_CEILING)), uCoreOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
