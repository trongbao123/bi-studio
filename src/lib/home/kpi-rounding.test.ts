import { describe, expect, it } from "vitest";
import { KpiMetric } from "./enums/KpiMetric.enum";
import { KpiTone } from "./enums/KpiTone.enum";
import { kpiTone } from "./kpi";

describe("kpiTone theo số đã làm tròn như hiển thị", () => {
  it("giữ chân 44,6 hiện 45% nên xanh; 34,6 hiện 35% nên không vàng", () => {
    expect(kpiTone(KpiMetric.Retention, 44.6)).toBe(KpiTone.Good);
    expect(kpiTone(KpiMetric.Retention, 34.6)).toBe(KpiTone.Neutral);
  });

  it("CTR 3,96 hiện 4,0% nên xanh; 2,96 hiện 3,0% nên không vàng", () => {
    expect(kpiTone(KpiMetric.Ctr, 3.96)).toBe(KpiTone.Good);
    expect(kpiTone(KpiMetric.Ctr, 2.96)).toBe(KpiTone.Neutral);
  });
});
