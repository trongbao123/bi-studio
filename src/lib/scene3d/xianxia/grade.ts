import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { Vector3, type IUniform } from "three";
import type { PostLook } from "@/lib/scene3d/xianxia/realms/realm-look";
import { GRADE_FRAGMENT, GRADE_VERTEX } from "@/lib/scene3d/xianxia/shaders/grade.glsl";

/**
 * Thông số chỉnh màu (không gian tuyến tính, trước tone mapping): `shadowTint` cộng vào vùng tối (xanh ngọc),
 * `highlightTint` nhân vào vùng sáng (ấm), cộng tương phản/bão hoà mềm và tối rìa.
 */
export const GRADE = {
  shadowTint: [0.002, 0.038, 0.05],
  highlightTint: [1.1, 1.02, 0.86],
  contrast: 1.08,
  saturation: 1.12,
  vignette: 0.22,
} as const;

/** Uniform của pass chỉnh màu; `uHaze` = độ lệch UV tối đa của sóng nhiệt (0 = tắt), `uTime` = giây tuyệt đối. */
export type GradeUniforms = {
  uShadowTint: IUniform<Vector3>;
  uHighlightTint: IUniform<Vector3>;
  uContrast: IUniform<number>;
  uSaturation: IUniform<number>;
  uVignette: IUniform<number>;
  uHaze: IUniform<number>;
  uTime: IUniform<number>;
};

/** Ghi phần chỉnh màu + sóng nhiệt của look vào uniform của pass chỉnh màu. */
export function applyPostLook(uniforms: GradeUniforms, look: PostLook): void {
  uniforms.uShadowTint.value.fromArray(look.grade.shadowTint);
  uniforms.uHighlightTint.value.fromArray(look.grade.highlightTint);
  uniforms.uContrast.value = look.grade.contrast;
  uniforms.uSaturation.value = look.grade.saturation;
  uniforms.uVignette.value = look.grade.vignette;
  uniforms.uHaze.value = look.haze;
}

/** Pass chỉnh màu của chuỗi hậu kỳ, đặt giữa bloom và đầu ra. */
export function createGradePass(): ShaderPass & { uniforms: GradeUniforms } {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uShadowTint: { value: new Vector3(...GRADE.shadowTint) },
      uHighlightTint: { value: new Vector3(...GRADE.highlightTint) },
      uContrast: { value: GRADE.contrast },
      uSaturation: { value: GRADE.saturation },
      uVignette: { value: GRADE.vignette },
      uHaze: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: GRADE_VERTEX,
    fragmentShader: GRADE_FRAGMENT,
  }) as ShaderPass & { uniforms: GradeUniforms };
}
