/** Phần chung: hệ số nhìn thấy theo sương mũ FogExp2 (hạt cộng màu không pha màu sương mà mờ dần). Cần `fog_pars_fragment`. */
export const FOG_VISIBILITY_CHUNK = /* glsl */ `
float fogVisibility() {
  #ifdef USE_FOG
  return exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  #else
  return 1.0;
  #endif
}
`;

/**
 * Cá: thân hình thoi dọc trục x (đầu +x, đuôi −x) đặt bằng ma trận instance; đuôi vẫy theo sóng chạy dọc thân, pha riêng mỗi con trong `aFish.x`.
 * `aFish.y` = tỉ lệ màu ấm. Cần define: FISH_BEAT, FISH_SWING.
 */
export const FISH_VERTEX = /* glsl */ `
attribute vec2 aFish;
uniform float uTime;
varying vec3 vNormalWorld;
varying vec3 vWorld;
varying vec2 vTint;
varying float vLocalY;
#include <fog_pars_vertex>
void main() {
  vec3 local = position;
  float tail = clamp((0.1 - local.x) / 0.8, 0.0, 1.0);
  local.z += sin(uTime * FISH_BEAT + aFish.x * 6.2832 + local.x * 6.0) * FISH_SWING * tail * tail;
  vec4 world = modelMatrix * instanceMatrix * vec4(local, 1.0);
  vNormalWorld = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
  vWorld = world.xyz;
  vTint = aFish;
  vLocalY = position.y;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

/**
 * Cá: lưng chàm–lục, bụng bạc sáng, một số con vàng ấm; sáng theo hướng mặt nước, tắt dần theo độ sâu, có vệt sáng dọc hông.
 * Cần define: SURFACE_Y, LIGHT_FALLOFF.
 */
export const FISH_FRAGMENT = /* glsl */ `
uniform vec3 uLightDir;
uniform vec3 uBackColor;
uniform vec3 uBellyColor;
uniform vec3 uWarmColor;
varying vec3 vNormalWorld;
varying vec3 vWorld;
varying vec2 vTint;
varying float vLocalY;
#include <fog_pars_fragment>
void main() {
  vec3 normal = normalize(vNormalWorld);
  float belly = clamp(0.5 - normal.y * 0.5, 0.0, 1.0);
  float facing = max(dot(normal, uLightDir), 0.0);
  float depthLight = exp(-max(SURFACE_Y - vWorld.y, 0.0) * LIGHT_FALLOFF);
  vec3 cool = mix(uBackColor, uBellyColor, belly);
  vec3 warm = uWarmColor * (0.7 + 0.6 * belly);
  vec3 base = mix(cool, warm, step(0.78, vTint.y));
  float lateral = smoothstep(0.045, 0.0, abs(vLocalY - 0.01));
  vec3 color = base * (0.55 + 1.1 * facing * depthLight) + base * 0.35 + uBellyColor * lateral * 0.35;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/**
 * Sứa: vị trí bằng ma trận instance, chuông co bóp và xúc tu đung đưa trong shader theo `aJelly` = (pha theo vòng, chu kỳ giây, màu, —),
 * cùng công thức `pulse` với `jellyPose`. `aPart` = −1 cho chuông, 0..1 dọc xúc tu (gốc → mút). Cần define: JELLY_SQUEEZE, JELLY_STRETCH.
 */
export const JELLY_VERTEX = /* glsl */ `
attribute float aPart;
attribute vec4 aJelly;
uniform float uTime;
varying float vPart;
varying float vTint;
varying vec3 vNormalView;
varying vec3 vViewPosition;
#include <fog_pars_vertex>
void main() {
  float pulse = 0.5 + 0.5 * sin(6.2832 * (uTime / aJelly.y + aJelly.x));
  vec3 local = position;
  if (aPart < -0.5) {
    local.xz *= 1.0 - JELLY_SQUEEZE * pulse;
    local.y *= 1.0 + JELLY_STRETCH * pulse;
  } else {
    float reach = aPart;
    local.xz *= 1.0 - JELLY_SQUEEZE * pulse * (1.0 - reach);
    local.x += sin(uTime * 1.7 + aJelly.x * 6.2832 + reach * 4.0) * 0.16 * reach;
    local.z += cos(uTime * 1.3 + aJelly.x * 12.566 + reach * 3.4) * 0.16 * reach;
  }
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(local, 1.0);
  vPart = aPart;
  vTint = aJelly.z;
  vNormalView = normalMatrix * mat3(instanceMatrix) * normal;
  vViewPosition = mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

/** Sứa: vỏ chuông trong suốt sáng ở mép, lõi phát quang vàng–cyan, xúc tu mờ dần về mút; vẽ cộng màu HDR cho bloom. */
export const JELLY_FRAGMENT = /* glsl */ `
uniform vec3 uCyan;
uniform vec3 uGold;
uniform float uGlow;
varying float vPart;
varying float vTint;
varying vec3 vNormalView;
varying vec3 vViewPosition;
#include <fog_pars_fragment>
${FOG_VISIBILITY_CHUNK}
void main() {
  vec3 normal = normalize(vNormalView);
  float rim = pow(1.0 - abs(dot(normal, normalize(-vViewPosition))), 2.0);
  float isBell = step(vPart, -0.5);
  float strand = (1.0 - vPart) * 0.55;
  float level = isBell * (0.26 + 0.95 * rim) + (1.0 - isBell) * strand;
  vec3 tint = mix(uCyan, uGold, vTint);
  float alpha = level * fogVisibility();
  gl_FragColor = vec4(tint * uGlow, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Hạt trôi trong hộp (bong bóng, phù du): vị trí tính hoàn toàn từ thuộc tính instance và `uTime`; nổi lên với `aSpeed` rồi quay về đáy hộp bằng `mod(`.
 * Song sinh CPU: `bubblePosition` (cùng hằng số lắc). `aStart` = điểm xuất phát, `aSpeed` = tốc độ nổi, `aPhase` = pha 0..1.
 * Uniform: uBoxMin, uBoxHeight, uSway, uSize (cỡ nhỏ nhất, lớn nhất).
 */
export const BUBBLE_VERTEX = /* glsl */ `
attribute vec3 aStart;
attribute float aSpeed;
attribute float aPhase;
uniform float uTime;
uniform vec3 uBoxMin;
uniform float uBoxHeight;
uniform float uSway;
uniform vec2 uSize;
varying vec2 vCorner;
varying float vFade;
varying float vSeed;
#include <fog_pars_vertex>
void main() {
  float rise = mod(aStart.y - uBoxMin.y + aSpeed * uTime, uBoxHeight);
  float turn = aPhase * 6.2832;
  vec3 center = vec3(aStart.x + uSway * sin(uTime * 0.9 + turn), uBoxMin.y + rise, aStart.z + uSway * cos(uTime * 0.7 + turn));
  float along = rise / uBoxHeight;
  vFade = smoothstep(0.0, 0.05, along) * (1.0 - smoothstep(0.93, 1.0, along));
  vSeed = aPhase;
  vCorner = position.xy;
  vec4 mvPosition = viewMatrix * modelMatrix * vec4(center, 1.0);
  mvPosition.xy += position.xy * mix(uSize.x, uSize.y, fract(aPhase * 7.31));
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

/** Bong bóng (`uRing` = 1): vòng mảnh sáng và điểm loé phản chiếu; phù du (`uRing` = 0): chấm mềm nhấp nháy. Vẽ cộng màu HDR. */
export const BUBBLE_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uRing;
uniform vec3 uColor;
varying vec2 vCorner;
varying float vFade;
varying float vSeed;
#include <fog_pars_fragment>
${FOG_VISIBILITY_CHUNK}
void main() {
  float radius = length(vCorner);
  if (radius > 1.0) discard;
  float ring = smoothstep(0.45, 0.85, radius) * (1.0 - smoothstep(0.7, 1.0, radius));
  float glint = smoothstep(0.38, 0.0, length(vCorner - vec2(-0.38, 0.4)));
  float dotLevel = exp(-radius * radius * 5.0) * (0.55 + 0.45 * sin(uTime * 1.4 + vSeed * 40.0));
  float level = mix(dotLevel, ring * 0.75 + glint * 0.9 + 0.06, uRing) * vFade * fogVisibility();
  gl_FragColor = vec4(uColor, level);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
