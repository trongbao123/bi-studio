import { describe, expect, it } from "vitest";
import { repeatedMotionIntervals } from "./qc-repeated-motion";

function samples(values: number[]): Buffer {
  return Buffer.concat(values.map(value => Buffer.alloc(192, value)));
}

describe("repeatedMotionIntervals", () => {
  it("định vị bản sao của chuỗi chuyển động kế tiếp, kể cả sai số nén nhỏ", () => {
    const scene = [10, 21, 35, 48, 61, 80, 105, 133];
    expect(repeatedMotionIntervals(samples([...scene, ...scene.map(v => v + 1), ...scene]))).toEqual([{ at: 2, until: 6 }]);
  });

  it("không biến cảnh tĩnh, pan chậm, hoặc một cut rồi giữ hình thành cảnh lặp", () => {
    const pan = Array.from({ length: 24 }, (_, i) => 60 + i);
    expect(repeatedMotionIntervals(samples([...pan, ...Array(24).fill(100), ...Array(24).fill(200)]))).toEqual([]);
  });
});
