import { describe, expect, it } from "vitest";
import { createStarfield } from "@/lib/scene3d/xianxia/realms/starfield";
import { createTienCanhAtmosphere, STAR_COUNT } from "@/lib/scene3d/xianxia/realms/tien-canh-atmosphere";

const SEED = 5;
const SNAPSHOT_STARS = 5;
const COMPONENTS = 3;
const STAR_RADIUS = 400;
const STAR_MIN_ELEVATION = 0.05;
const STAR_RENDER_ORDER = -9;
const RADIUS_TOLERANCE = 1e-3;

/** Năm sao đầu của `createStars` cũ (seed 5, 2000 sao, bán kính 400, độ cao tối thiểu 0,05), chốt trước khi tách sang `starfield.ts`. */
const SNAPSHOT_POSITIONS = Float32Array.from([
  16.49911117553711, 338.0566101074219, -213.17953491210938, 360.62005615234375, 63.48772430419922, 161.0045928955078, 171.35546875, 321.92193603515625, -164.32762145996094, 22.690824508666992,
  399.3183288574219, -5.478108882904053, 128.37457275390625, 367.1496276855469, 93.38688659667969,
]);
const SNAPSHOT_TRAITS = Float32Array.from([
  1.600232481956482, 0.4002021849155426, 0.7001132965087891, 1.997938871383667, 0.9288972616195679, 0.8938676714897156, 1.878273606300354, 0.5751118659973145, 0.8355692028999329, 1.6000651121139526,
  0.8323568105697632, 0.7000316977500916, 1.600000023841858, 0.9842384457588196, 0.699999988079071,
]);

function firstValues(array: ArrayLike<number>): number[] {
  return Array.from(array).slice(0, SNAPSHOT_STARS * COMPONENTS);
}

describe("createStarfield", () => {
  const time = { value: 0 };
  const stars = createStarfield({ seed: SEED, count: STAR_COUNT, radius: STAR_RADIUS, minElevation: STAR_MIN_ELEVATION, time });

  it("cùng tham số với Tiên cảnh ra đúng 5 sao đầu của createStars cũ (vị trí và thuộc tính)", () => {
    expect(firstValues(stars.geometry.getAttribute("position").array)).toEqual(Array.from(SNAPSHOT_POSITIONS));
    expect(firstValues(stars.geometry.getAttribute("aStar").array)).toEqual(Array.from(SNAPSHOT_TRAITS));
  });

  it("Tiên cảnh vẫn dùng đúng starfield: 5 sao đầu trong khí quyển giữ nguyên", () => {
    const atmosphere = createTienCanhAtmosphere({ seed: SEED });
    const found = atmosphere.group.getObjectByName("stars") as typeof stars;
    expect(firstValues(found.geometry.getAttribute("position").array)).toEqual(Array.from(SNAPSHOT_POSITIONS));
    expect(found.renderOrder).toBe(STAR_RENDER_ORDER);
    atmosphere.dispose();
  });

  it("có đúng `count` sao trên mặt cầu bán kính `radius`, độ cao ≥ minElevation", () => {
    const positions = stars.geometry.getAttribute("position");
    expect(positions.count).toBe(STAR_COUNT);
    for (let index = 0; index < positions.count; index += 1) {
      const length = Math.hypot(positions.getX(index), positions.getY(index), positions.getZ(index));
      expect(Math.abs(length - STAR_RADIUS)).toBeLessThan(RADIUS_TOLERANCE);
      expect(positions.getY(index) / STAR_RADIUS).toBeGreaterThanOrEqual(STAR_MIN_ELEVATION - RADIUS_TOLERANCE);
    }
  });

  it("minElevation âm cho sao dưới đường chân trời; số sao và bán kính theo tham số", () => {
    const wide = createStarfield({ seed: SEED, count: 300, radius: 250, minElevation: -0.8, time });
    const positions = wide.geometry.getAttribute("position");
    expect(positions.count).toBe(300);
    let below = 0;
    for (let index = 0; index < positions.count; index += 1) {
      expect(Math.abs(Math.hypot(positions.getX(index), positions.getY(index), positions.getZ(index)) - 250)).toBeLessThan(RADIUS_TOLERANCE);
      if (positions.getY(index) < 0) below += 1;
    }
    expect(below).toBeGreaterThan(0);
  });

  it("uniform thời gian là chính đối tượng `time` truyền vào; tên và thứ tự vẽ giữ như cũ", () => {
    const material = stars.material as unknown as { uniforms: { uTime: unknown } };
    expect(material.uniforms.uTime).toBe(time);
    expect(stars.name).toBe("stars");
    expect(stars.renderOrder).toBe(STAR_RENDER_ORDER);
  });
});
