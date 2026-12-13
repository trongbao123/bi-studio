import { describe, expect, it, vi } from "vitest";
import { applyPostLook, createGradePass, GRADE, type GradeUniforms } from "@/lib/scene3d/xianxia/grade";
import type { PostLook } from "@/lib/scene3d/xianxia/realms/realm-look";
import { disposePasses, GRADE_MIN_BLOOM_SCALE, postPassOrder } from "@/lib/scene3d/xianxia/post-fx";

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

  it("chất lượng thấp (bloomScale dưới ngưỡng) bỏ pass chỉnh màu", () => {
    expect(postPassOrder({ bloomScale: GRADE_MIN_BLOOM_SCALE - 0.05, smaa: false })).toEqual(["render", "bloom", "output"]);
    expect(postPassOrder({ bloomScale: GRADE_MIN_BLOOM_SCALE, smaa: false })).toContain("grade");
  });

  it("disposePasses gọi dispose đúng một lần cho từng pass có dispose", () => {
    const passes = [{ dispose: vi.fn() }, { dispose: vi.fn() }, {}, { dispose: vi.fn() }];
    disposePasses(passes);
    for (const pass of passes) if ("dispose" in pass) expect(pass.dispose).toHaveBeenCalledTimes(1);
  });
});

describe("áp look lên pass chỉnh màu", () => {
  const look: PostLook = {
    grade: { shadowTint: [0.1, 0.2, 0.3], highlightTint: [1.0, 0.9, 0.8], contrast: 1.2, saturation: 0.9, vignette: 0.3 },
    bloomStrength: 0.5,
    haze: 0.004,
  };

  it("pass mới có haze 0 và time 0 (không đổi hình khi chưa áp look)", () => {
    const pass = createGradePass();
    expect(pass.uniforms.uHaze.value).toBe(0);
    expect(pass.uniforms.uTime.value).toBe(0);
    for (const name of ["uHaze", "uTime"]) expect(pass.material.fragmentShader).toContain(name);
  });

  it("applyPostLook ghi đúng từng giá trị look vào uniform", () => {
    const pass = createGradePass();
    applyPostLook(pass.uniforms as unknown as GradeUniforms, look);
    expect(pass.uniforms.uShadowTint.value.toArray()).toEqual([0.1, 0.2, 0.3]);
    expect(pass.uniforms.uHighlightTint.value.toArray()).toEqual([1.0, 0.9, 0.8]);
    expect(pass.uniforms.uContrast.value).toBe(1.2);
    expect(pass.uniforms.uSaturation.value).toBe(0.9);
    expect(pass.uniforms.uVignette.value).toBe(0.3);
    expect(pass.uniforms.uHaze.value).toBe(0.004);
  });

  it("áp look lần hai ghi đè hoàn toàn, không giữ giá trị cũ", () => {
    const pass = createGradePass();
    applyPostLook(pass.uniforms as unknown as GradeUniforms, look);
    applyPostLook(pass.uniforms as unknown as GradeUniforms, { grade: { ...GRADE, shadowTint: [...GRADE.shadowTint], highlightTint: [...GRADE.highlightTint] }, bloomStrength: 0.36, haze: 0 });
    expect(pass.uniforms.uHaze.value).toBe(0);
    expect(pass.uniforms.uShadowTint.value.toArray()).toEqual([...GRADE.shadowTint]);
  });
});
