import { describe, expect, it } from "vitest";
import { CTR_GOOD, CTR_LOW, RETENTION_GOOD, RETENTION_LOW, ctrTone, retentionTone } from "./metric-tone";
import { MetricTone } from "./enums/MetricTone.enum";

describe("AC-8 ngưỡng CTR và giữ chân", () => {
  it("giữ đúng ngưỡng chủ kênh chốt", () => {
    expect([CTR_GOOD, CTR_LOW, RETENTION_GOOD, RETENTION_LOW]).toEqual([4, 3, 45, 35]);
  });

  it.each([[4, MetricTone.Good], [3.5, MetricTone.Mid], [3, MetricTone.Mid], [2.9, MetricTone.Low], [null, MetricTone.None]])("CTR %s", (value, tone) => {
    expect(ctrTone(value)).toBe(tone);
  });

  it.each([[45, MetricTone.Good], [40, MetricTone.Mid], [35, MetricTone.Mid], [34, MetricTone.Low], [null, MetricTone.None]])("giữ chân %s", (value, tone) => {
    expect(retentionTone(value)).toBe(tone);
  });
});
