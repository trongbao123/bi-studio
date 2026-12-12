import { describe, expect, it } from "vitest";
import { dragonSpine, flightPoint } from "@/lib/scene3d/xianxia/flight-path";
import { buildSkyPixels, SKY_HEIGHT, SKY_WIDTH, STAGE_DRAGON_PATH, STAGE_PHOENIX_PATH } from "@/lib/scene3d/xianxia/stage";
import { DRAGON_MODEL_BODY_LENGTH, DRAGON_MODEL_SAMPLES } from "@/lib/scene3d/xianxia/dragon-model";

function luminanceAt(pixels: Uint8Array, column: number, row: number): number {
  const base = (row * SKY_WIDTH + column) * 4;
  return 0.2126 * pixels[base] + 0.7152 * pixels[base + 1] + 0.0722 * pixels[base + 2];
}

describe("nền trời sân khấu", () => {
  const pixels = buildSkyPixels(0);

  it("đỉnh trời chàm tối, chân trời xanh tím sáng hơn", () => {
    const top = luminanceAt(pixels, 5, 2);
    const horizon = luminanceAt(pixels, 5, SKY_HEIGHT - 3);
    expect(horizon).toBeGreaterThan(top);
    expect(pixels[(2 * SKY_WIDTH + 5) * 4 + 2]).toBeGreaterThan(pixels[(2 * SKY_WIDTH + 5) * 4]);
  });

  it("có vài ngôi sao sáng nổi hẳn trên nền và dựng lại y hệt theo seed", () => {
    let stars = 0;
    for (let row = 4; row < SKY_HEIGHT / 3; row++) {
      for (let column = 4; column < SKY_WIDTH / 2; column++) {
        if (luminanceAt(pixels, column, row) > 150) stars++;
      }
    }
    expect(stars).toBeGreaterThanOrEqual(4);
    expect(stars).toBeLessThan(400);
    expect(Buffer.compare(Buffer.from(buildSkyPixels(0)), Buffer.from(pixels))).toBe(0);
  });

  it("có quầng trăng mờ: một vùng sáng lan rộng ở nửa trên", () => {
    let brightest = 0;
    let brightestColumn = 0;
    for (let column = 0; column < SKY_WIDTH; column += 8) {
      const value = luminanceAt(pixels, column, Math.round(SKY_HEIGHT * 0.25));
      if (value > brightest) {
        brightest = value;
        brightestColumn = column;
      }
    }
    const farAway = luminanceAt(pixels, (brightestColumn + SKY_WIDTH / 2) % SKY_WIDTH, Math.round(SKY_HEIGHT * 0.25));
    expect(brightest).toBeGreaterThan(farAway + 25);
  });
});

describe("dựng nền trời", () => {
  it("ghi thẳng từng kênh, không cấp phát mảng cho mỗi điểm ảnh", () => {
    expect(buildSkyPixels.toString()).not.toMatch(/pixels\.set\(\[/);
  });
});

describe("đường bay rồng và phượng trên sân khấu", () => {
  const MIN_CLEARANCE = 5;
  const SAMPLE_STEP_SEC = 0.25;
  const SPAN_SEC = 60;

  it("phượng không bao giờ chui vào thân rồng: cách xương sống rồng ≥ MIN_CLEARANCE", () => {
    const spacing = DRAGON_MODEL_BODY_LENGTH / (DRAGON_MODEL_SAMPLES - 1);
    let nearest = Infinity;
    for (let tSec = 0; tSec <= SPAN_SEC; tSec += SAMPLE_STEP_SEC) {
      const [px, py, pz] = flightPoint(STAGE_PHOENIX_PATH, tSec);
      const spine = dragonSpine(STAGE_DRAGON_PATH, tSec, DRAGON_MODEL_SAMPLES, spacing);
      for (let node = 0; node < DRAGON_MODEL_SAMPLES; node++) nearest = Math.min(nearest, Math.hypot(spine[3 * node] - px, spine[3 * node + 1] - py, spine[3 * node + 2] - pz));
    }
    expect(nearest).toBeGreaterThanOrEqual(MIN_CLEARANCE);
  });
});
