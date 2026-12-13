/** Mức sáng tối đa của màu thân (tuyến tính); chỉ viền phát sáng, mắt, râu mới vượt ngưỡng bloom. */
export const DRAGON_BODY_MAX_LEVEL = 0.78;

/**
 * Vảy rồng pha lê: thân là InstancedMesh nên `uCount` cho biết số đốt hiển thị; `uSpacing` (đơn vị thế giới) giữ độ dài vảy
 * không đổi khi đổi số đốt.
 * Phần đầu dùng chung chương trình này không qua instancing (vị trí dọc thân = 0).
 */
export const DRAGON_SCALE_VERTEX = /* glsl */ `
uniform float uCount;
uniform float uSpacing;
varying vec3 vNormalView;
varying vec3 vViewPosition;
varying vec3 vLocal;
varying float vNodeIndex;
varying float vAlong;
varying float vRadius;
varying float vBase;
varying float vHalfZ;

void main() {
  vec4 localPosition = vec4(position, 1.0);
  vec3 localNormal = normal;
  float nodeIndex = 0.0;
  vec3 scale = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
  float radius = scale.x;
  float halfZ = scale.z;
  float base = 0.0;
  #ifdef USE_INSTANCING
    mat4 placement = instanceMatrix;
    scale = vec3(length(placement[0].xyz), length(placement[1].xyz), length(placement[2].xyz));
    localNormal = mat3(placement) * (normal / (scale * scale));
    localPosition = placement * localPosition;
    nodeIndex = float(gl_InstanceID);
    radius = scale.x;
    halfZ = scale.z;
    base = nodeIndex * uSpacing;
  #endif
  vLocal = position;
  vRadius = radius;
  vHalfZ = halfZ;
  vBase = base;
  vNodeIndex = nodeIndex;
  vAlong = nodeIndex / max(uCount - 1.0, 1.0);
  vec4 viewPosition = modelViewMatrix * localPosition;
  vViewPosition = -viewPosition.xyz;
  vNormalView = normalize(normalMatrix * localNormal);
  gl_Position = projectionMatrix * viewPosition;
}
`;

/** Vảy xếp so le chồng lớp, viền vàng kim, bụng ngà có khía ngang, mép sáng fresnel xanh lam–cyan; màu thân kẹp dưới ngưỡng bloom. */
export const DRAGON_SCALE_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uCyan;
uniform vec3 uIce;
uniform vec3 uGold;
varying vec3 vNormalView;
varying vec3 vViewPosition;
varying vec3 vLocal;
varying float vNodeIndex;
varying float vAlong;
varying float vRadius;
varying float vBase;
varying float vHalfZ;

const float BODY_MAX_LEVEL = ${DRAGON_BODY_MAX_LEVEL.toFixed(2)};
const float ROWS_PER_UNIT = 2.5;
const float MAX_COLUMNS = 12.0;
const vec3 LIGHT_VIEW = vec3(-0.35, 0.8, 0.5);

float hash21(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec3 normal = normalize(vNormalView);
  vec3 viewDir = normalize(vViewPosition);
  float facing = clamp(dot(normal, viewDir), 0.0, 1.0);
  float fresnel = pow(1.0 - facing, 2.6);
  float lit = clamp(0.5 + 0.5 * dot(normal, normalize(LIGHT_VIEW)), 0.0, 1.0);

  float columns = max(7.0, floor(MAX_COLUMNS * vRadius / 0.9 / 2.0) * 2.0);
  float angle = atan(vLocal.y, vLocal.x) / 6.2831853 * columns;
  float row = (vBase + vLocal.z * vHalfZ) * ROWS_PER_UNIT;
  float rowIndex = floor(row);
  float stagger = 0.5 * mod(rowIndex, 2.0);
  vec2 cellId = vec2(floor(angle + stagger), rowIndex);
  vec2 inCell = vec2(fract(angle + stagger), fract(row));

  float arcDistance = distance(inCell, vec2(0.5, 0.0));
  float freeEdge = smoothstep(0.55, 0.82, arcDistance);
  float rim = smoothstep(0.06, 0.0, abs(arcDistance - 0.84));
  float shadowUnder = smoothstep(0.1, 0.6, arcDistance);
  float cellTone = hash21(cellId);

  vec3 color = mix(uDeep, uMid, clamp(lit * lit * 1.1 + cellTone * 0.12, 0.0, 1.0));
  color = mix(color, uCyan * 0.9, smoothstep(0.62, 1.0, lit) * 0.5);
  color = mix(color * 0.72, color, shadowUnder);
  color = mix(color, uCyan * 0.85, freeEdge * 0.45 + vAlong * 0.1);
  float belly = smoothstep(-0.55, -0.92, vLocal.y);
  float bellyBands = 0.62 + 0.38 * step(0.5, fract(row * 1.6));
  color = mix(color, mix(uIce, uGold, 0.5) * 0.95 * bellyBands, belly * 0.9);
  float spineRidge = smoothstep(0.78, 0.97, vLocal.y);
  float goldRim = rim * step(0.35, cellTone) * (1.0 - belly);
  color = mix(color, uGold * 0.9, max(goldRim * 0.7, spineRidge * 0.6));

  float glitterSeed = hash21(cellId + 17.0);
  float glitter = step(0.97, glitterSeed) * (0.5 + 0.5 * sin(uTime * 3.0 + glitterSeed * 60.0));
  color += uIce * glitter * 0.2;
  color = min(color, vec3(BODY_MAX_LEVEL));
  vec3 glow = uCyan * fresnel * 0.2 + uGold * goldRim * 0.1;

  gl_FragColor = vec4(color + glow, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Đỉnh dùng cho vật liệu kim loại/răng/sừng và vây: hỗ trợ instancing (răng, bờm), có `uv`. */
export const DRAGON_PLAIN_VERTEX = /* glsl */ `
varying vec3 vNormalView;
varying vec3 vViewPosition;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec4 localPosition = vec4(position, 1.0);
  vec3 localNormal = vec3(0.0, 0.0, 1.0);
  #ifdef HAS_NORMAL
    localNormal = normal;
  #endif
  #ifdef USE_INSTANCING
    localNormal = mat3(instanceMatrix) * localNormal;
    localPosition = instanceMatrix * localPosition;
  #endif
  vec4 viewPosition = modelViewMatrix * localPosition;
  vViewPosition = -viewPosition.xyz;
  vNormalView = normalize(normalMatrix * localNormal);
  gl_Position = projectionMatrix * viewPosition;
}
`;

/** Sừng, răng, móng: nền tối → sáng theo hướng đèn, dọc thân ống sáng dần về mũi, viền fresnel nhẹ. */
export const DRAGON_METAL_FRAGMENT = /* glsl */ `
uniform vec3 uDark;
uniform vec3 uLight;
varying vec3 vNormalView;
varying vec3 vViewPosition;
varying vec2 vUv;

const vec3 LIGHT_VIEW = vec3(-0.35, 0.8, 0.5);

void main() {
  vec3 normal = normalize(vNormalView);
  float facing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  float lit = clamp(0.5 + 0.5 * dot(normal, normalize(LIGHT_VIEW)), 0.0, 1.0);
  vec3 color = mix(uDark, uLight, clamp(lit * 0.75 + vUv.y * 0.35, 0.0, 1.0));
  color += uLight * pow(1.0 - facing, 3.0) * 0.18;
  gl_FragColor = vec4(min(color, vec3(${DRAGON_BODY_MAX_LEVEL.toFixed(2)})), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Màng vây bán trong suốt: gốc vàng ấm, mép cyan nhạt mờ dần, gân vàng tại `uv.x` nguyên. */
export const DRAGON_FIN_FRAGMENT = /* glsl */ `
uniform vec3 uBase;
uniform vec3 uTip;
uniform vec3 uGold;
uniform float uOpacity;
varying vec2 vUv;

void main() {
  float ribDistance = abs(fract(vUv.x + 0.5) - 0.5);
  float rib = smoothstep(0.07, 0.0, ribDistance) * smoothstep(0.0, 0.12, vUv.y);
  float membraneBands = 0.93 + 0.07 * sin(vUv.y * 38.0);
  vec3 membrane = mix(uBase, uTip, smoothstep(0.0, 0.95, vUv.y)) * membraneBands;
  float root = smoothstep(0.22, 0.0, vUv.y);
  vec3 color = mix(membrane, uGold * 0.9, max(rib * 0.9, root * 0.85));
  float alpha = mix(0.78, 0.22, pow(vUv.y, 0.9)) * uOpacity + rib * 0.3 + root * 0.2;
  gl_FragColor = vec4(min(color, vec3(${DRAGON_BODY_MAX_LEVEL.toFixed(2)})), clamp(alpha, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
