/**
 * Puff mây: quad quay về camera ngay trong vertex shader, vị trí = offset bảng + trôi chậm theo `uTime` (thuần t).
 * Puff sát camera nhỏ dần về 0 (quad suy biến, không raster) để không tốn fill-rate.
 * Cần define: PUFF_FADE_NEAR, PUFF_FADE_FAR, PUFF_DRIFT, PUFF_MAX_VIEW_RATIO.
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
  mvPosition.xy += position.xy * min(aSize, PUFF_MAX_VIEW_RATIO * length(mvPosition.xyz)) * live;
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
 * Màu chặn ở `CLOUD_COLOR_CEILING` (dưới ngưỡng bloom). Cần define: PUFF_PEAK_ALPHA, CLOUD_COLOR_CEILING, PUFF_RAMP_FROM, PUFF_RAMP_TO, PUFF_BODY_WEIGHT, PUFF_DENSITY_WEIGHT, PUFF_BIAS, PUFF_EDGE_SOFTNESS.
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
  float alpha = smoothstep(PUFF_RAMP_FROM, PUFF_RAMP_TO, body * PUFF_BODY_WEIGHT + density * PUFF_DENSITY_WEIGHT - PUFF_BIAS) * smoothstep(0.0, PUFF_EDGE_SOFTNESS, 1.0 - radius2) * PUFF_PEAK_ALPHA * vFade * uBankOpacity;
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
 * Lõi: sương mềm nhiều tầng tần số, lấy mẫu ba mặt phẳng (triplanar) theo vị trí thế giới dọc đường nhìn nên không bị kéo thành vệt,
 * trôi theo `uTime` và theo camera (ba tầng ở độ sâu khác nhau cho thị sai); chuyển sáng-tối rộng, sáng dần về phía đèn chính `uKeyLight`.
 * Độ đục `uCoreOpacity`. Cần define: CLOUD_COLOR_CEILING.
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

float triplanar(vec3 point, vec3 weights, float scale, vec2 flow) {
  vec3 scaled = point * scale;
  float onX = texture2D(uPuff, scaled.yz + flow).r;
  float onY = texture2D(uPuff, scaled.xz + flow + vec2(0.37, 0.71)).r;
  float onZ = texture2D(uPuff, scaled.xy + flow + vec2(0.53, 0.19)).r;
  return onX * weights.x + onY * weights.y + onZ * weights.z;
}

float coreLayer(vec3 direction, vec3 weights, float reach, float scale, float flow) {
  vec3 point = cameraPosition - uBankCenter + direction * reach;
  return triplanar(point, weights, scale, vec2(uTime * flow, uTime * flow * 0.6));
}

void main() {
  vec3 direction = normalize(vViewDirection);
  vec3 sharpened = pow(abs(direction), vec3(4.0));
  vec3 weights = sharpened / (sharpened.x + sharpened.y + sharpened.z);
  float broad = coreLayer(direction, weights, 4.0, 0.07, 0.012);
  float middle = coreLayer(direction, weights, 7.0, 0.13, -0.009);
  float fine = coreLayer(direction, weights, 11.0, 0.24, 0.006);
  float density = smoothstep(0.0, 1.0, clamp((0.55 * broad + 0.3 * middle + 0.15 * fine - 0.5) * 3.2 + 0.5, 0.0, 1.0));
  float towardLight = dot(direction, uKeyLight) * 0.5 + 0.5;
  vec3 shadow = uVeil * 0.4;
  vec3 lit = uVeil * 1.35 + uVeilRim * 0.4;
  vec3 color = mix(shadow, lit, density) + uVeilRim * towardLight * towardLight * (0.2 + 0.5 * density);
  gl_FragColor = vec4(min(color, vec3(CLOUD_COLOR_CEILING)), uCoreOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
