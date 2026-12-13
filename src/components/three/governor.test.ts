import { describe, expect, it } from "vitest";
import { createGovernor } from "./governor";

function run(gov: ReturnType<typeof createGovernor>, startMs: number, stepMs: number, totalMs: number): number {
  let trips = 0;
  for (let t = startMs; t <= startMs + totalMs; t += stepMs) if (gov.sample(t)) trips += 1;
  return trips;
}

describe("createGovernor", () => {
  it("2 s nhịp 30 ms báo hạ bậc đúng 1 lần rồi tự reset", () => {
    expect(run(createGovernor(), 0, 30, 2100)).toBe(1);
  });

  it("2 s nhịp 16 ms không báo hạ bậc", () => {
    expect(run(createGovernor(), 0, 16, 2100)).toBe(0);
  });

  it("delta lớn hơn 250 ms bị bỏ qua", () => {
    const gov = createGovernor();
    gov.sample(0);
    expect(gov.sample(5000)).toBe(false);
    expect(run(gov, 5000, 16, 2100)).toBe(0);
  });

  it("reset giữa cửa sổ xoá tích luỹ", () => {
    const gov = createGovernor();
    expect(run(gov, 0, 30, 1000)).toBe(0);
    gov.reset();
    expect(run(gov, 2000, 16, 1500)).toBe(0);
  });
});
