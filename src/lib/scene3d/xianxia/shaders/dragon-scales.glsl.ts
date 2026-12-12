/**
 * Vảy rồng pha lê: thân là InstancedMesh nên `uCount` cho biết số đốt hiển thị; `uSpacing` (đơn vị thế giới) giữ độ dài vảy
 * không đổi khi đổi số đốt.
 * Phần đầu dùng chung chương trình này không qua instancing (vị trí dọc thân = 0).
 */
export const DRAGON_SCALE_VERTEX = /* glsl */ `
uniform float uCount;
varying vec3 vNormalView;
varying vec3 vViewPosition;
varying vec3 vLocal;
varying float vNodeIndex;
varying float vAlong;

void main() {
  vec4 localPosition = vec4(position, 1.0);
  vec3 localNormal = normal;
  float nodeIndex = 0.0;
  #ifdef USE_INSTANCING
    mat4 placement = instanceMatrix;
    vec3 scale = vec3(length(placement[0].xyz), length(placement[1].xyz), length(placement[2].xyz));
    localNormal = mat3(placement) * (normal / (scale * scale));
    localPosition = placement * localPosition;
    nodeIndex = float(gl_InstanceID);
  #endif
  vLocal = position;
  vNodeIndex = nodeIndex;
  vAlong = nodeIndex / max(uCount - 1.0, 1.0);
  vec4 viewPosition = modelViewMatrix * localPosition;
  vViewPosition = -viewPosition.xyz;
  vNormalView = normalize(normalMatrix * localNormal);
  gl_Position = projectionMatrix * viewPosition;
}
`;

/** Vảy xếp so le, viền vàng kim, mép sáng fresnel xanh lam–cyan, lấp lánh pha lê theo thời gian. */
export const DRAGON_SCALE_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uSpacing;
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

const float SCALE_COLUMNS = 14.0;
const float ROWS_PER_UNIT = 4.6;
const vec3 LIGHT_VIEW = vec3(-0.35, 0.8, 0.5);

float hash21(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec3 normal = normalize(vNormalView);
  vec3 viewDir = normalize(vViewPosition);
  float fresnel = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 2.4);
  float lit = 0.5 + 0.5 * dot(normal, normalize(LIGHT_VIEW));

  float angle = atan(vLocal.y, vLocal.x) / 6.2831853 * SCALE_COLUMNS;
  float row = (vNodeIndex + vLocal.z * 0.5) * uSpacing * ROWS_PER_UNIT;
  float rowIndex = floor(row);
  vec2 cellId = vec2(floor(angle + 0.5 * mod(rowIndex, 2.0)), rowIndex);
  vec2 inCell = vec2(fract(angle + 0.5 * mod(rowIndex, 2.0)), fract(row));
  float arcDistance = distance(inCell, vec2(0.5, 1.05));
  float rim = smoothstep(0.07, 0.0, abs(arcDistance - 0.7));
  float facet = smoothstep(0.25, 0.75, arcDistance);

  vec3 color = mix(uDeep, uMid, lit);
  color = mix(color, uCyan, facet * 0.4 + vAlong * 0.3);
  float belly = smoothstep(-0.15, -0.75, vLocal.y);
  color = mix(color, uIce, belly * 0.55);
  float spineRidge = smoothstep(0.7, 0.95, vLocal.y);
  color = mix(color, uGold, max(rim * 0.6, spineRidge * 0.8));
  color += uIce * fresnel * 0.85;

  float glitterSeed = hash21(cellId);
  float glitter = step(0.955, glitterSeed) * (0.5 + 0.5 * sin(uTime * 3.0 + glitterSeed * 60.0));
  color += uIce * glitter * 0.9;

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
