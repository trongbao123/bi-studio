import { describe, expect, it } from "vitest";
import { roofGeometry } from "@/lib/scene3d/xianxia/realms/pagoda-roof";

const HALF = 8;
const GOLD_RED_OVER_BLUE = 1.5;
const MIN_GOLD_SHARE = 0.36;
const MIN_TILE_LUMA = 0.12;
const MIN_GOLD_LUMA = 0.48;

function vertexColors(): number[][] {
  const colors = roofGeometry(HALF).getAttribute("color");
  return Array.from({ length: colors.count }, (_, index) => [colors.getX(index), colors.getY(index), colors.getZ(index)]);
}

const isGold = (color: number[]): boolean => color[0] > color[2] * GOLD_RED_OVER_BLUE;
const luma = (color: number[]): number => 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];

describe("AC-5 mái tháp đọc được từ xa", () => {
  it("ngói đủ sáng để không chìm thành mảng xám tối", () => {
    const tiles = vertexColors().filter((color) => !isGold(color));
    const mean = tiles.reduce((sum, color) => sum + luma(color), 0) / tiles.length;
    expect(mean).toBeGreaterThan(MIN_TILE_LUMA);
  });

  it("viền hiên và bờ nóc vàng kim chiếm một phần rõ rệt trên mái", () => {
    const colors = vertexColors();
    const share = colors.filter(isGold).length / colors.length;
    expect(share).toBeGreaterThan(MIN_GOLD_SHARE);
  });

  it("vàng kim đủ sáng để ánh lên trên nền ngói xanh", () => {
    const gold = vertexColors().filter(isGold);
    const mean = gold.reduce((sum, color) => sum + luma(color), 0) / gold.length;
    expect(mean).toBeGreaterThan(MIN_GOLD_LUMA);
  });
});
