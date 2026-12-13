const GLSL_FLOAT_DIGITS = 4;

/** Số thực viết đúng dạng hằng GLSL (luôn có dấu chấm thập phân) để đưa vào `defines`. */
export function glslFloat(value: number): string {
  return value.toFixed(GLSL_FLOAT_DIGITS);
}

/**
 * Hoa văn caustics dưới nước: ba họ sóng sin cong vênh theo thời gian, lấy đỉnh sáng mảnh của từng họ rồi cộng thành mạng lưới.
 * `causticAt(xz, t)` trả độ sáng 0..1 theo toạ độ ngang thế giới.
 */
export const CAUSTICS_CHUNK = /* glsl */ `
float causticRidge(float wave) {
  return pow(max(1.0 - abs(wave), 0.0), 7.0);
}

float causticAt(vec2 xz, float t) {
  vec2 q = xz * 0.33;
  float first = sin(q.x * 1.7 + sin(q.y * 1.3 + t * 0.6) * 1.8 + t * 0.4);
  float second = sin(q.y * 1.9 + sin(q.x * 1.1 - t * 0.5) * 1.8 - t * 0.3);
  float third = sin((q.x + q.y) * 1.3 + sin((q.x - q.y) * 1.7 + t * 0.7) * 1.5);
  return clamp((causticRidge(first) + causticRidge(second) + causticRidge(third)) * 0.5, 0.0, 1.0);
}
`;

/** Đáy biển: đỉnh mang màu và pháp tuyến; cần define: không có. */
export const SEABED_VERTEX = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vVertexColor;
#include <fog_pars_vertex>
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vVertexColor = color;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

/**
 * Cát đáy biển: màu đỉnh nhân ánh sáng mặt nước tắt dần theo độ sâu, thêm caustics chạy trên mặt hướng lên. Cần define: SURFACE_Y, LIGHT_FALLOFF.
 */
export const SEABED_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec3 uLightDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vVertexColor;
#include <fog_pars_fragment>
${CAUSTICS_CHUNK}
void main() {
  vec3 normal = normalize(vNormal);
  float facing = max(dot(normal, uLightDir), 0.0);
  float depthLight = exp(-max(SURFACE_Y - vWorld.y, 0.0) * LIGHT_FALLOFF);
  float glints = causticAt(vWorld.xz, uTime);
  vec3 lit = uAmbientColor + uSunColor * facing * depthLight;
  vec3 color = vVertexColor * lit + uSunColor * glints * glints * facing * depthLight * 0.9;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export const SURFACE_BELOW_VERTEX = /* glsl */ `
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

/**
 * Mặt nước nhìn từ dưới: trong cửa sổ Snell (góc nhìn gần thẳng đứng) thấy trời sáng xanh gợn sóng và đốm sáng,
 * ngoài cửa sổ là phản xạ toàn phần tối màu nước. Cần define: SNELL_COS_FROM, SNELL_COS_TO.
 */
export const SURFACE_BELOW_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec3 uWindowColor;
uniform vec3 uMirrorColor;
varying vec3 vWorld;
#include <fog_pars_fragment>
${CAUSTICS_CHUNK}
void main() {
  vec2 swell = vWorld.xz * 0.09;
  float slopeX = cos(swell.x * 1.7 + uTime * 0.5) * 0.12 + cos(swell.y * 2.3 - uTime * 0.7 + swell.x) * 0.08;
  float slopeZ = cos(swell.y * 1.9 - uTime * 0.45) * 0.12 + cos(swell.x * 2.9 + uTime * 0.6 + swell.y) * 0.08;
  vec3 normal = normalize(vec3(slopeX, -1.0, slopeZ));
  vec3 viewDirection = normalize(vWorld - cameraPosition);
  float straightness = abs(dot(viewDirection, normal));
  float window = smoothstep(SNELL_COS_FROM, SNELL_COS_TO, straightness);
  float sparkle = causticAt(vWorld.xz * 0.45, uTime * 1.3);
  vec3 sky = uWindowColor * (0.75 + 0.55 * sparkle);
  vec3 color = mix(uMirrorColor, sky, window);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export const LIGHT_SHAFT_VERTEX = /* glsl */ `
attribute vec4 aShaft;
varying vec4 vShaft;
varying vec3 vWorld;
void main() {
  vShaft = aShaft;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/**
 * Tia sáng xiên từ mặt nước: `aShaft` = (ngang −1..1, dọc 0 trên..1 dưới, độ mạnh, pha). Sáng ở lõi tia, tắt dần xuống sâu và khi ra xa, lấp lánh chậm.
 * Vẽ cộng màu (alpha 1: cường độ chỉ là `level`), không ghi độ sâu. Cần define: SHAFT_FAR.
 */
export const LIGHT_SHAFT_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uStrength;
uniform vec3 uShaftColor;
varying vec4 vShaft;
varying vec3 vWorld;
void main() {
  float across = 1.0 - abs(vShaft.x);
  float core = across * across;
  float reach = pow(max(1.0 - vShaft.y, 0.0), 1.4) * smoothstep(0.0, 0.14, vShaft.y);
  float shimmer = 0.75 + 0.25 * sin(uTime * 0.6 + vShaft.w * 6.2832);
  float distanceFade = 1.0 - smoothstep(SHAFT_FAR * 0.5, SHAFT_FAR, length(vWorld - cameraPosition));
  float level = core * reach * vShaft.z * shimmer * distanceFade * uStrength;
  gl_FragColor = vec4(uShaftColor * level, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Rong: cụm lá thuôn nhọn, lắc hoàn toàn trong shader theo pha riêng của từng cây (`aPhase`), lắc mạnh dần về ngọn theo đường cong chữ S. */
export const SEAWEED_VERTEX = /* glsl */ `
attribute float aPhase;
uniform float uTime;
varying float vHeight;
varying float vPhase;
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  float height = position.y;
  vec3 bent = position;
  float strength = height * height;
  float sway = sin(uTime * 1.2 + aPhase * 6.2832 + height * 2.6) + 0.4 * sin(uTime * 2.1 + aPhase * 17.0 + height * 5.4);
  bent.x += sway * SWAY_AMPLITUDE * strength;
  bent.z += (cos(uTime * 0.9 + aPhase * 12.566 + height * 2.1) + 0.3 * sin(uTime * 1.7 + aPhase * 9.0 + height * 4.2)) * SWAY_AMPLITUDE * 0.6 * strength;
  vec4 world = modelMatrix * instanceMatrix * vec4(bent, 1.0);
  vHeight = height;
  vPhase = aPhase;
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

/** Rong: từ lục chàm ở gốc sang lục ngọc phát sáng ở ngọn (HDR cho bloom), tối đi theo độ sâu. Cần define: SURFACE_Y, LIGHT_FALLOFF. */
export const SEAWEED_FRAGMENT = /* glsl */ `
uniform vec3 uRootColor;
uniform vec3 uTipColor;
varying float vHeight;
varying float vPhase;
varying vec3 vWorld;
#include <fog_pars_fragment>
void main() {
  float depthLight = exp(-max(SURFACE_Y - vWorld.y, 0.0) * LIGHT_FALLOFF);
  float ramp = smoothstep(0.0, 1.0, vHeight);
  vec3 tint = mix(uRootColor, uTipColor, ramp);
  tint *= 0.8 + 0.4 * fract(vPhase * 7.0);
  vec3 lit = tint * (0.45 + 0.9 * depthLight);
  lit += uTipColor * ramp * ramp * ramp * 0.55;
  gl_FragColor = vec4(lit, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export const WATER_GRADIENT_VERTEX = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = position;
  vec4 clip = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
  gl_Position = clip.xyww;
}
`;

/**
 * Nền nước vô tận quanh camera: màu chân trời khớp sương nước, sáng dần sang lam ngọc phía trên (về mặt nước),
 * tối dần sang chàm phía dưới (về vực sâu), thêm quầng sáng quanh hướng nguồn sáng.
 */
export const WATER_GRADIENT_FRAGMENT = /* glsl */ `
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uAbyss;
uniform vec3 uLightDir;
varying vec3 vDirection;
void main() {
  vec3 direction = normalize(vDirection);
  vec3 upper = mix(uHorizon, uZenith, smoothstep(0.0, 0.75, direction.y));
  vec3 lower = mix(uHorizon, uAbyss, smoothstep(0.0, 0.6, -direction.y));
  vec3 color = mix(lower, upper, step(0.0, direction.y));
  color += uZenith * pow(max(dot(direction, uLightDir), 0.0), 5.0) * 0.5;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
