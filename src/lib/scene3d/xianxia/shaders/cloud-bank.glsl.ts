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
  vec2 uv = vCorner * 0.5 + vec2(vPhase * 7.3, vPhase * 3.1);
  float density = 0.6 * texture2D(uPuff, uv).r + 0.4 * texture2D(uPuff, uv * 2.3 + vec2(0.31, 0.17)).r;
  float lightSide = texture2D(uPuff, uv + normalize(vKeyView.xy + vec2(0.0001)) * 0.12).r;
  float alpha = smoothstep(0.22, 0.52, body * 0.5 + density * 0.8 - 0.2) * smoothstep(0.0, 0.5, 1.0 - radius2) * PUFF_PEAK_ALPHA * vFade * uBankOpacity;
  float facing = dot(normalize(vec3(vCorner, body)), vKeyView);
  float backlit = smoothstep(0.0, 0.8, -vKeyView.z);
  float edgeLit = smoothstep(0.0, 0.18, density - lightSide);
  float rim = edgeLit * (0.45 + 0.55 * max(smoothstep(0.0, 0.9, facing), backlit));
  float shade = clamp(0.5 + 0.5 * facing + (density - lightSide) * 1.4, 0.0, 1.0);
  float thickness = smoothstep(0.35, 0.7, density + 0.25 * body);
  vec3 mist = uVeil * 1.4 + uVeilRim * 0.45;
  vec3 color = mix(uVeil * 0.35, mist, thickness * (0.15 + 0.85 * shade)) + uVeilRim * rim * (0.9 + 0.8 * density);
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
uniform vec3 uBankCenter;
varying vec3 vViewDirection;

float coreLayer(vec3 direction, float reach, float scale, float flow) {
  vec3 point = cameraPosition - uBankCenter + direction * reach;
  vec2 uv = vec2(point.x + point.z * 0.5, point.y + point.z * 0.37) * scale + vec2(0.37, 0.71) * reach;
  return texture2D(uPuff, uv + vec2(uTime * flow, uTime * flow * 0.6)).r;
}

void main() {
  vec3 direction = normalize(vViewDirection);
  float nearLayer = coreLayer(direction, 3.0, 0.18, 0.021);
  float midLayer = coreLayer(direction, 6.0, 0.27, -0.015);
  float farLayer = coreLayer(direction, 10.0, 0.4, 0.01);
  float density = smoothstep(0.4, 0.6, 0.45 * nearLayer + 0.35 * midLayer + 0.2 * farLayer);
  float towardLight = dot(direction, uKeyLight) * 0.5 + 0.5;
  vec3 color = mix(uVeil * 0.25, uVeil * 1.2, density);
  color += uVeilRim * smoothstep(0.35, 0.9, density) * (0.3 + 0.7 * towardLight) * 0.7;
  gl_FragColor = vec4(min(color, vec3(CLOUD_COLOR_CEILING)), uCoreOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
