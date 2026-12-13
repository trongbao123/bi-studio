import { describe, expect, it } from "vitest";
import { createGradePass, GRADE } from "@/lib/scene3d/xianxia/grade";
import { postPassOrder } from "@/lib/scene3d/xianxia/post-fx";

describe("chỉnh màu điện ảnh (8v)", () => {
  it("vùng tối ngả xanh ngọc (xanh lá/lam trội đỏ), highlight ngả ấm (đỏ trội lam)", () => {
    expect(GRADE.shadowTint[2]).toBeGreaterThan(GRADE.shadowTint[0]);
    expect(GRADE.shadowTint[1]).toBeGreaterThan(GRADE.shadowTint[0]);
    expect(GRADE.highlightTint[0]).toBeGreaterThan(GRADE.highlightTint[2]);
  });

  it("tương phản mềm, bão hoà tăng nhẹ", () => {
    expect(GRADE.contrast).toBeGreaterThan(1);
    expect(GRADE.contrast).toBeLessThanOrEqual(1.25);
    expect(GRADE.saturation).toBeGreaterThanOrEqual(1);
    expect(GRADE.saturation).toBeLessThanOrEqual(1.3);
  });

  it("pass mang đúng giá trị GRADE trong uniform và shader dùng chúng", () => {
    const pass = createGradePass();
    expect(pass.uniforms.uShadowTint.value.toArray()).toEqual([...GRADE.shadowTint]);
    expect(pass.uniforms.uHighlightTint.value.toArray()).toEqual([...GRADE.highlightTint]);
    for (const name of ["uShadowTint", "uHighlightTint", "uContrast", "uSaturation"]) expect(pass.material.fragmentShader).toContain(name);
  });

  it("thứ tự pass: vẽ → bloom → chỉnh màu → (SMAA) → xuất", () => {
    expect(postPassOrder({ bloomScale: 0.5, smaa: false })).toEqual(["render", "bloom", "grade", "output"]);
    expect(postPassOrder({ bloomScale: 0.5, smaa: true })).toEqual(["render", "bloom", "grade", "smaa", "output"]);
  });
});
