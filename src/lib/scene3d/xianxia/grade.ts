import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { Vector3 } from "three";
import { GRADE_FRAGMENT, GRADE_VERTEX } from "@/lib/scene3d/xianxia/shaders/grade.glsl";

/**
 * Thông số chỉnh màu (không gian tuyến tính, trước tone mapping): `shadowTint` cộng vào vùng tối (xanh ngọc),
 * `highlightTint` nhân vào vùng sáng (ấm), cộng tương phản/bão hoà mềm và tối rìa.
 */
export const GRADE = {
  shadowTint: [0.004, 0.034, 0.046],
  highlightTint: [1.08, 1.02, 0.9],
  contrast: 1.08,
  saturation: 1.12,
  vignette: 0.22,
} as const;

/** Pass chỉnh màu của chuỗi hậu kỳ, đặt giữa bloom và đầu ra. */
export function createGradePass(): ShaderPass {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uShadowTint: { value: new Vector3(...GRADE.shadowTint) },
      uHighlightTint: { value: new Vector3(...GRADE.highlightTint) },
      uContrast: { value: GRADE.contrast },
      uSaturation: { value: GRADE.saturation },
      uVignette: { value: GRADE.vignette },
    },
    vertexShader: GRADE_VERTEX,
    fragmentShader: GRADE_FRAGMENT,
  });
}
