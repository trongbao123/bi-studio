import { describe, expect, it } from "vitest";
import { DeltaDirection } from "./enums/DeltaDirection.enum";
import { DeltaUnit } from "./enums/DeltaUnit.enum";
import { KpiMetric } from "./enums/KpiMetric.enum";
import { KpiTone } from "./enums/KpiTone.enum";
import { countChange, kpiDelta, kpiTone, pointChange } from "./kpi";

describe("kpiTone", () => {
  it("AC-4: CTR 4,0 xanh, 3,94 trung tính, 3,0 trung tính, 2,94 vàng", () => {
    expect(kpiTone(KpiMetric.Ctr, 4)).toBe(KpiTone.Good);
    expect(kpiTone(KpiMetric.Ctr, 3.94)).toBe(KpiTone.Neutral);
    expect(kpiTone(KpiMetric.Ctr, 3)).toBe(KpiTone.Neutral);
    expect(kpiTone(KpiMetric.Ctr, 2.94)).toBe(KpiTone.Low);
  });

  it("AC-4: giữ chân phút 2 — 45 xanh, 44,4 trung tính, 35 trung tính, 34,4 vàng", () => {
    expect(kpiTone(KpiMetric.Retention, 45)).toBe(KpiTone.Good);
    expect(kpiTone(KpiMetric.Retention, 44.4)).toBe(KpiTone.Neutral);
    expect(kpiTone(KpiMetric.Retention, 35)).toBe(KpiTone.Neutral);
    expect(kpiTone(KpiMetric.Retention, 34.4)).toBe(KpiTone.Low);
  });

  it("AC-4: thiếu số thì không tô màu", () => {
    expect(kpiTone(KpiMetric.Ctr, null)).toBe(KpiTone.Neutral);
    expect(kpiTone(KpiMetric.Retention, null)).toBe(KpiTone.Neutral);
  });
});

describe("kpiDelta", () => {
  it("AC-5: tăng có ▲ và dấu đơn vị phần trăm", () => {
    expect(kpiDelta(10, DeltaUnit.Percent)).toEqual({ direction: DeltaDirection.Up, text: "▲ 10%" });
  });

  it("AC-5: giảm có ▼, điểm dùng dấu phẩy thập phân", () => {
    expect(kpiDelta(-0.4, DeltaUnit.Points)).toEqual({ direction: DeltaDirection.Down, text: "▼ 0,4 điểm" });
  });

  it("AC-5: số video tăng không có đơn vị", () => {
    expect(kpiDelta(3, DeltaUnit.Count)).toEqual({ direction: DeltaDirection.Up, text: "▲ 3" });
  });

  it("AC-5: không đổi thì hướng ngang, không mũi tên", () => {
    expect(kpiDelta(0, DeltaUnit.Points)).toEqual({ direction: DeltaDirection.Flat, text: "0 điểm" });
  });

  it("AC-5: thiếu số so sánh thì ẩn (null)", () => {
    expect(kpiDelta(null, DeltaUnit.Percent)).toBeNull();
  });
});

describe("pointChange / countChange", () => {
  it("AC-5: chênh điểm làm tròn 1 chữ số; thiếu một vế thì null", () => {
    expect(pointChange(3.84, 4.22)).toBe(-0.4);
    expect(pointChange(null, 4)).toBeNull();
    expect(pointChange(4, null)).toBeNull();
  });

  it("AC-5: số video so với kỳ trước; kỳ trước = 0 hoặc null thì ẩn (không có mốc để so)", () => {
    expect(countChange(24, 21)).toBe(3);
    expect(countChange(24, 0)).toBeNull();
    expect(countChange(24, null)).toBeNull();
  });
});
