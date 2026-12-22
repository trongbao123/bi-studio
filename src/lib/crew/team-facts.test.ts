import { describe, expect, it } from "vitest";
import type { PlanLimits } from "@/lib/ai/plan-limits";
import { isProviderLimited, roleThreshold } from "./team-facts";

describe("roleThreshold (ngưỡng đúng code: Life Doctor 80, Critic lịch sử 75, QC 90)", () => {
  it("critic: dùng ngưỡng thấp nhất 75, ghi chú nêu cả hai kênh", () => {
    expect(roleThreshold("critic")).toEqual({ value: 75, note: "Chuyện đời 80 · Lịch sử 75" });
  });
  it("qc: 90; vai không chấm: null", () => {
    expect(roleThreshold("qc")).toEqual({ value: 90, note: "QC video 90" });
    expect(roleThreshold("writer")).toBeNull();
  });
});

describe("isProviderLimited (hết lượt khi cửa sổ gói đầy và chưa tới giờ mở lại)", () => {
  const NOW = new Date("2026-12-22T05:00:00Z");
  const plan = (percent: number, resetsAt: string | null): PlanLimits => ({ codex: { plan: "plus", at: "2026-12-22T04:00:00Z", windows: [{ label: "Khung 5 giờ", percent, resetsAt }] } });
  it("đầy 100% và còn trước giờ mở lại thì hết lượt", () => {
    expect(isProviderLimited("codex-cli", plan(100, "2026-12-22T07:20:00Z"), NOW)).toBe(true);
  });
  it("đã qua giờ mở lại thì không còn hết lượt (snapshot cũ)", () => {
    expect(isProviderLimited("codex-cli", plan(100, "2026-12-22T04:30:00Z"), NOW)).toBe(false);
  });
  it("chưa đầy, hoặc nguồn không có snapshot, thì không hết lượt", () => {
    expect(isProviderLimited("codex-cli", plan(99, "2026-12-22T07:20:00Z"), NOW)).toBe(false);
    expect(isProviderLimited("claude-cli", plan(100, null), NOW)).toBe(false);
    expect(isProviderLimited("gemini-cli", plan(100, null), NOW)).toBe(false);
  });
});

describe("review vòng 1: ngưỡng QC theo cài đặt thật", () => {
  it("qc dùng ngưỡng đạt truyền vào (loadQcThresholds), mặc định 90", () => {
    expect(roleThreshold("qc", { qcPass: 85 })).toEqual({ value: 85, note: "QC video 85" });
    expect(roleThreshold("qc")).toEqual({ value: 90, note: "QC video 90" });
  });
});
