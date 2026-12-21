import { describe, expect, it } from "vitest";
import { OWNER_REWRITE_LEASE_MINUTES } from "./constants/owner-feedback.constant";

/** Ngân sách dựng life mặc định (phút) — khớp DEFAULT_BUDGET_MINUTES ở pipeline/life-budget.ts. */
const LIFE_BUDGET_MINUTES = 230;

describe("lease claim viết lại theo góp ý", () => {
  it("dài hơn ngân sách dựng life để worker khác không claim trùng chương đang viết", () => {
    expect(OWNER_REWRITE_LEASE_MINUTES).toBeGreaterThan(LIFE_BUDGET_MINUTES);
  });
});
