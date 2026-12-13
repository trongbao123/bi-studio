import { describe, expect, it } from "vitest";
import { MIST_BANDS } from "@/lib/scene3d/xianxia/realms/tien-canh-vista";
import { SKY_PALETTE } from "@/lib/scene3d/xianxia/shaders/sky-palette";

const TEAL_INDIGO_HUE = { min: 175, max: 250 } as const;

function hueDegrees(red: number, green: number, blue: number): number {
  const top = Math.max(red, green, blue);
  const span = top - Math.min(red, green, blue);
  if (span === 0) return 0;
  const sector = top === red ? ((green - blue) / span) % 6 : top === green ? (blue - red) / span + 2 : (red - green) / span + 4;
  return (sector * 60 + 360) % 360;
}

function hexToRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

describe("AC-1 bảng màu trời: xanh ngọc-chàm, không tím", () => {
  it("mọi nấc trời (trừ đỉnh gần đen) nằm trong dải hue xanh ngọc đến chàm", () => {
    for (const [name, color] of Object.entries(SKY_PALETTE)) {
      const hue = hueDegrees(color[0], color[1], color[2]);
      expect(hue, name).toBeGreaterThanOrEqual(TEAL_INDIGO_HUE.min);
      expect(hue, name).toBeLessThanOrEqual(TEAL_INDIGO_HUE.max);
    }
  });

  it("chân trời là xanh ngọc sáng hơn các nấc phía trên", () => {
    const luma = (color: readonly number[]) => 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];
    expect(luma(SKY_PALETTE.horizon)).toBeGreaterThan(luma(SKY_PALETTE.low));
    expect(SKY_PALETTE.horizon[1]).toBeGreaterThan(SKY_PALETTE.horizon[0] * 1.5);
  });

  it("các dải sương xen núi cũng không tím", () => {
    for (const band of MIST_BANDS) {
      const [red, green, blue] = hexToRgb(band.color);
      const hue = hueDegrees(red, green, blue);
      expect(hue, band.color).toBeGreaterThanOrEqual(TEAL_INDIGO_HUE.min);
      expect(hue, band.color).toBeLessThanOrEqual(TEAL_INDIGO_HUE.max);
    }
  });
});
