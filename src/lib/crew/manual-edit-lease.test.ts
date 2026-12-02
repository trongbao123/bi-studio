import { describe, expect, it } from "vitest";
import { canReclaimManualEdit, MANUAL_EDIT_LEASE_MS } from "./manual-edit-lease";

describe("manual edit lease recovery", () => {
  const now = 100 * MANUAL_EDIT_LEASE_MS;
  const lease = { jobId: 12, token: "attempt-a", expiresAt: now - 1, previousStatus: "held" as const };
  const request = { lease, jobId: 12, now, videoStatus: "rendering" as const, jobRunUrl: "manual-run", videoRunUrl: "manual-run" };

  it("allows the same immutable job after the heartbeat expires", () => {
    expect(canReclaimManualEdit(request)).toBe(true);
  });

  it("rejects a changed job, an active lease, and an unrelated renderer", () => {
    expect(canReclaimManualEdit({ ...request, jobId: 13 })).toBe(false);
    expect(canReclaimManualEdit({ ...request, lease: { ...lease, expiresAt: now + 1 } })).toBe(false);
    expect(canReclaimManualEdit({ ...request, videoRunUrl: "daily-run" })).toBe(false);
  });
});
