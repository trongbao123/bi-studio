import { expect, it } from "vitest";
import { grokCreditUsageOf } from "./gpu-center";

it("prefers the current period and explicit credit percentage", () => {
  const end = "2026-12-09T00:00:00Z";
  expect(grokCreditUsageOf({ config: { creditUsagePercent: 0, currentPeriod: { end }, used: { val: 20 }, monthlyLimit: { val: 30 } } }))
    .toEqual({ usedPercent: 0, resetsAt: end });
});

it("handles legacy monthly credits and unavailable billing", () => {
  expect(grokCreditUsageOf({ config: { used: { val: 5 }, monthlyLimit: { val: 20 } } })).toEqual({ usedPercent: 25, resetsAt: null });
  expect(grokCreditUsageOf({ config: { used: {}, monthlyLimit: {} } })).toBeNull();
  expect(grokCreditUsageOf({ config: null })).toBeNull();
});
