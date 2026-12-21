import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({ paused: vi.fn(), sync: vi.fn(), prune: vi.fn() }));
vi.mock("@/lib/ai/call-log-store", () => ({ pruneCallLog: mocks.prune }));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: mocks.paused }));
vi.mock("@/lib/vidiq-stats", () => ({ syncVidiqStats: mocks.sync }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("daily cron pause", () => {
  it.each([true, false, "unavailable"] as const)("dispatches only maintenance while paused=%s and retains stats sync", async (paused) => {
    vi.stubEnv("CRON_SECRET", "cron-fixture");
    vi.stubEnv("GITHUB_REPOSITORY", "test/repo");
    vi.stubEnv("GH_TOKEN", "fixture-token");
    if (paused === "unavailable") mocks.paused.mockRejectedValue(new Error("settings unavailable"));
    else mocks.paused.mockResolvedValue(paused);
    mocks.sync.mockResolvedValue({ count: 2 });
    const dispatch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", dispatch);
    const response = await GET(new Request("http://127.0.0.1/api/cron/daily", { headers: { authorization: "Bearer cron-fixture" } }));
    expect(response.status).toBe(200);
    const body = { ref: "main", ...(paused ? { inputs: { maintenance_only: true } } : {}) };
    expect(dispatch).toHaveBeenCalledWith(expect.stringContaining("daily.yml/dispatches"), expect.objectContaining({ body: JSON.stringify(body) }));
    expect(mocks.sync).toHaveBeenCalledOnce();
  });

  it("dọn nhật ký lượt gọi AI mỗi lần chạy; dọn lỗi không làm hỏng cron (AC-4)", async () => {
    vi.stubEnv("CRON_SECRET", "cron-fixture");
    vi.stubEnv("GITHUB_REPOSITORY", "test/repo");
    vi.stubEnv("GH_TOKEN", "fixture-token");
    mocks.paused.mockResolvedValue(false);
    mocks.sync.mockResolvedValue({ count: 0 });
    mocks.prune.mockRejectedValue(new Error("db chết"));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const response = await GET(new Request("http://127.0.0.1/api/cron/daily", { headers: { authorization: "Bearer cron-fixture" } }));
    expect(response.status).toBe(200);
    expect(mocks.prune).toHaveBeenCalledOnce();
  });
});
