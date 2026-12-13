import { Mesh } from "three";
import { describe, expect, it } from "vitest";
import { createFloatingIslands } from "@/lib/scene3d/xianxia/realms/tien-canh-vista";

const UP_FACING = 0.9;
const DOWN_FACING = -0.3;
const MOSS_GREEN_LEAD = 0.04;

function greenLead(normalTest: (normalY: number) => boolean): number {
  const islands = createFloatingIslands(3, { value: 0 });
  let sum = 0;
  let count = 0;
  islands.traverse((node) => {
    const mesh = node as Mesh;
    if (mesh.name !== "sky-island") return;
    const normals = mesh.geometry.getAttribute("normal");
    const colors = mesh.geometry.getAttribute("color");
    for (let index = 0; index < colors.count; index++) {
      if (!normalTest(normals.getY(index))) continue;
      sum += colors.getY(index) - colors.getZ(index) * 0.5 - colors.getX(index) * 0.5;
      count += 1;
    }
  });
  return count === 0 ? 0 : sum / count;
}

describe("AC-2 đảo bay có rêu theo pháp tuyến", () => {
  it("mặt hướng lên xanh rêu hơn hẳn mặt dưới/mặt đứng", () => {
    const top = greenLead((normalY) => normalY > UP_FACING);
    const underside = greenLead((normalY) => normalY < DOWN_FACING);
    expect(top - underside).toBeGreaterThan(MOSS_GREEN_LEAD);
  });
});
