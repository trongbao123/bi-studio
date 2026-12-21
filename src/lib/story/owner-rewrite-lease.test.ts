import { describe, expect, it } from "vitest";
import { OWNER_REWRITE_LEASE_MINUTES } from "./constants/owner-feedback.constant";

/** Trần step render (phút) — khớp timeout-minutes của .github/workflows/render.yml. */
const RENDER_STEP_TIMEOUT_MINUTES = 300;

describe("lease claim viết lại theo góp ý", () => {
  it("dài hơn trần step render để worker khác không claim trùng chương đang viết", () => {
    expect(OWNER_REWRITE_LEASE_MINUTES).toBeGreaterThan(RENDER_STEP_TIMEOUT_MINUTES);
  });
});
