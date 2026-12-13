export type SkyPaletteStep = readonly [number, number, number];

/**
 * Bảng màu trời (không gian tuyến tính) từ đỉnh xuống chân trời: chàm đêm sâu, lam chàm, lam ngọc, rồi xanh ngọc sáng ở chân trời
 * để cảnh ngả xanh ngọc thay vì tím; điểm vàng ấm đến từ đèn lồng và hậu kỳ.
 */
export const SKY_PALETTE = {
  zenith: [0.002, 0.007, 0.034],
  mid: [0.004, 0.024, 0.115],
  low: [0.012, 0.075, 0.2],
  horizon: [0.025, 0.16, 0.25],
} as const satisfies Record<string, SkyPaletteStep>;

export type SkyPalette = Record<"zenith" | "mid" | "low" | "horizon", SkyPaletteStep>;

/** Chuỗi GLSL `vec3(r, g, b)` cho một nấc màu, để dán vào hằng của shader. */
export function glslVec3(step: SkyPaletteStep): string {
  return `vec3(${step.map((channel) => channel.toFixed(4)).join(", ")})`;
}
