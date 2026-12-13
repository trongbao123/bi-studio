import { type Mesh, type ShaderMaterial } from "three";
import { describe, expect, it, vi } from "vitest";
import * as overlayModule from "@/lib/scene3d/xianxia/world-overlay";
import { createScreenOverlay } from "@/lib/scene3d/xianxia/world-overlay";

const materialOf = (overlay: ReturnType<typeof createScreenOverlay>): ShaderMaterial => (overlay.mesh as Mesh).material as ShaderMaterial;

describe("lớp tối của ảnh tĩnh", () => {
  it("độ đục 0 thì ẩn hẳn; lớn hơn 0 thì hiện và ghi vào uOpacity", () => {
    const overlay = createScreenOverlay({ name: "screen-dim", color: [0, 0, 0] });
    expect(overlay.mesh.visible).toBe(false);
    overlay.setOpacity(0.35);
    expect(overlay.mesh.visible).toBe(true);
    expect(materialOf(overlay).uniforms.uOpacity.value).toBe(0.35);
    overlay.setOpacity(0);
    expect(overlay.mesh.visible).toBe(false);
  });

  it("vẽ sau mọi vật thể của cảnh, không thử và không ghi độ sâu, mang tên đã đặt", () => {
    const overlay = createScreenOverlay({ name: "screen-dim", color: [0, 0, 0] });
    const material = materialOf(overlay);
    expect(overlay.mesh.name).toBe("screen-dim");
    expect(overlay.mesh.renderOrder).toBeGreaterThan(910);
    expect(material.depthTest).toBe(false);
    expect(material.depthWrite).toBe(false);
  });

  it("dispose giải phóng geometry và material", () => {
    const overlay = createScreenOverlay({ name: "screen-dim", color: [0, 0, 0] });
    const geometry = vi.spyOn((overlay.mesh as Mesh).geometry, "dispose");
    const material = vi.spyOn(materialOf(overlay), "dispose");
    overlay.dispose();
    expect(geometry).toHaveBeenCalledTimes(1);
    expect(material).toHaveBeenCalledTimes(1);
  });
});

describe("mây chuyển cảnh không còn là lớp phủ màn hình", () => {
  it("module không còn xuất chế độ mây (cloudDrift, cloudAlpha) và shader không có noise mây", () => {
    expect(Object.keys(overlayModule).sort()).toEqual(["createScreenOverlay"]);
    const overlay = createScreenOverlay({ name: "screen-dim", color: [0, 0, 0] });
    expect(materialOf(overlay).fragmentShader).not.toContain("cloudFbm");
    expect(Object.keys(materialOf(overlay).uniforms)).not.toContain("uNoise");
  });
});
