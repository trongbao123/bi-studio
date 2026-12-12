/** Khai báo shader đỉnh: bảng xương sống (RGBA float, hàng 0 vị trí, 1 hướng lên, 2 hướng ngang) và toạ độ thân `aBody = (sau-đầu, ngang, lên)`. */
export const DRAGON_MODEL_BEND_VERTEX_PARS = /* glsl */ `
uniform sampler2D uSpine;
uniform float uSpineCount;
uniform float uSpineSpacing;
attribute vec3 aBody;
varying vec3 vRimNormal;
varying vec3 vRimView;
vec3 bentPosition;
vec3 bentNormal;

vec3 spineTexel(int row, int lower, int upper, float blend) {
  return mix(texelFetch(uSpine, ivec2(lower, row), 0).xyz, texelFetch(uSpine, ivec2(upper, row), 0).xyz, blend);
}

void bendBody() {
  float index = clamp(aBody.x / uSpineSpacing, 0.0, uSpineCount - 1.0);
  int lower = int(floor(index));
  int upper = min(lower + 1, int(uSpineCount) - 1);
  float blend = index - float(lower);
  vec3 centre = spineTexel(0, lower, upper, blend);
  vec3 up = normalize(spineTexel(1, lower, upper, blend));
  vec3 side = normalize(spineTexel(2, lower, upper, blend));
  vec3 forward = cross(side, up);
  bentPosition = centre + side * aBody.y + up * aBody.z;
  bentNormal = normalize(forward * normal.x + side * normal.y + up * normal.z);
}
`;

/** Thân `main` của shader đỉnh: uốn đỉnh và pháp tuyến một lần ở đầu `main`, rồi truyền pháp tuyến/hướng nhìn cho viền sáng. */
export const DRAGON_MODEL_BEND_VERTEX = {
  mainStart: "void main() {\n  bendBody();",
  normal: "vec3 objectNormal = bentNormal;",
  position: "vec3 transformed = bentPosition;",
  projected: "#include <project_vertex>\n  vRimNormal = normalMatrix * bentNormal;\n  vRimView = -mvPosition.xyz;",
} as const;

/** Khai báo shader mảnh cho viền sáng (rim). `uRim` đã nhân sẵn cường độ, cộng vào ánh sáng ra chứ không đổi màu gốc. */
export const DRAGON_MODEL_RIM_FRAGMENT_PARS = /* glsl */ `
uniform vec3 uRim;
uniform float uRimPower;
varying vec3 vRimNormal;
varying vec3 vRimView;
`;

/** Viền sáng fresnel cộng vào `outgoingLight` ngay trước khi ghi màu ra. */
export const DRAGON_MODEL_RIM_FRAGMENT = /* glsl */ `
  float rimFacing = 1.0 - clamp(abs(dot(normalize(vRimNormal), normalize(vRimView))), 0.0, 1.0);
  outgoingLight += uRim * pow(rimFacing, uRimPower);
  #include <opaque_fragment>
`;
