import { describe, expect, it } from "vitest";
import { createFrameClock, createFrameGate } from "./frame-clock";

describe("createFrameClock", () => {
  it("lần đầu trả 0, rồi cộng bước thật và kẹp bước lớn", () => {
    const clock = createFrameClock();
    expect(clock.advance(0)).toBe(0);
    expect(clock.advance(16)).toBeCloseTo(0.016, 6);
    expect(clock.advance(600_016)).toBeCloseTo(0.116, 6);
  });

  it("reset đưa đồng hồ về trạng thái ban đầu", () => {
    const clock = createFrameClock();
    clock.advance(0);
    clock.advance(50);
    clock.reset();
    expect(clock.advance(9_000)).toBe(0);
  });
});

function countRenders(gate: ReturnType<typeof createFrameGate>, displayHz: number, ms: number): number {
  const step = 1000 / displayHz;
  let renders = 0;
  for (let t = 0; t < ms; t += step) if (gate.shouldRender(t)) renders += 1;
  return renders;
}

describe("createFrameGate", () => {
  it("màn 144 Hz vẽ khoảng 60 lần mỗi giây", () => {
    const n = countRenders(createFrameGate(60), 144, 1000);
    expect(n).toBeGreaterThanOrEqual(58);
    expect(n).toBeLessThanOrEqual(62);
  });

  it("màn 60 Hz vẽ 59-61 lần", () => {
    const n = countRenders(createFrameGate(60), 60, 1000);
    expect(n).toBeGreaterThanOrEqual(59);
    expect(n).toBeLessThanOrEqual(61);
  });

  it("fps 30 trên màn 60 Hz vẽ 29-31 lần", () => {
    const n = countRenders(createFrameGate(30), 60, 1000);
    expect(n).toBeGreaterThanOrEqual(29);
    expect(n).toBeLessThanOrEqual(31);
  });

  it("khung trễ 500 ms không gây vẽ dồn", () => {
    const gate = createFrameGate(60);
    gate.shouldRender(0);
    expect(gate.shouldRender(500)).toBe(true);
    expect(gate.shouldRender(507)).toBe(false);
  });

  it("reset cho phép vẽ ngay khung kế", () => {
    const gate = createFrameGate(60);
    gate.shouldRender(0);
    gate.reset();
    expect(gate.shouldRender(1)).toBe(true);
  });

  it.each([0, -30, Number.NaN, Number.POSITIVE_INFINITY])("từ chối fps không hợp lệ %s", (fps) => {
    expect(() => createFrameGate(fps)).toThrow(RangeError);
  });
});
