import { describe, expect, it, vi } from "vitest";
import { canReclaimManualEdit, confirmedTerminalManualRun, legacyManualRunUrl, MANUAL_EDIT_LEASE_MS } from "./manual-edit-lease";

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

describe("legacy job ownership", () => {
  const runUrl = "https://github.com/example/studio/actions/runs/123";
  const now = 10 * MANUAL_EDIT_LEASE_MS;
  const prior = new Date(now - MANUAL_EDIT_LEASE_MS - 1);
  const state = { jobRunUrl: runUrl, videoRunUrl: runUrl, now, startedAt: prior, updatedAt: prior, videoStatus: "rendering" as const };

  it("requires an idle matching run before offering legacy recovery", () => {
    expect(legacyManualRunUrl(state)).toBe(runUrl);
    expect(legacyManualRunUrl({ ...state, updatedAt: new Date(now) })).toBeNull();
    expect(legacyManualRunUrl({ ...state, videoRunUrl: "new-run" })).toBeNull();
    expect(legacyManualRunUrl({ ...state, jobRunUrl: null, videoRunUrl: null })).toBeNull();
    expect(legacyManualRunUrl({ ...state, videoStatus: "ready" })).toBeNull();
    expect(legacyManualRunUrl({ ...state, videoStatus: "ready", retiring: true })).toBe(runUrl);
  });

  it("only accepts completion of the exact configured repository and run", async () => {
    vi.stubEnv("GITHUB_REPOSITORY", undefined);
    vi.stubEnv("GH_REPO", "example/studio");
    vi.stubEnv("GH_TOKEN", "fixture-token");
    const fetchRun = vi.fn().mockResolvedValueOnce(Response.json({ id: 123, status: "in_progress" }))
      .mockResolvedValueOnce(Response.json({ id: 456, status: "completed" }))
      .mockResolvedValueOnce(Response.json({ id: 123, status: "completed" }));
    vi.stubGlobal("fetch", fetchRun);
    try {
      expect(await confirmedTerminalManualRun(runUrl)).toBeNull();
      expect(await confirmedTerminalManualRun(runUrl)).toBeNull();
      expect(await confirmedTerminalManualRun(runUrl)).toBe(runUrl);
      expect(await confirmedTerminalManualRun(runUrl.replace("example/studio", "other/studio"))).toBeNull();
      expect(fetchRun).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});
