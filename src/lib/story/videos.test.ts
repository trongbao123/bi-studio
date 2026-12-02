import { afterEach, describe, expect, it, vi } from "vitest";
import { queueVideo } from "./videos";

const mocks = vi.hoisted(() => ({ paused: vi.fn(), insert: vi.fn(), values: vi.fn(), returning: vi.fn() }));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: mocks.paused }));
vi.mock("@/db", () => ({ db: () => ({ insert: mocks.insert }) }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("automatic render dispatch", () => {
  it.each([true, false, "unavailable"] as const)("preserves the new queue record while paused=%s", async (paused) => {
    vi.stubEnv("GITHUB_ACTIONS", "");
    vi.stubEnv("GH_REPO", "test/repo");
    vi.stubEnv("GH_TOKEN", "fixture-token");
    if (paused === "unavailable") mocks.paused.mockRejectedValue(new Error("settings unavailable"));
    else mocks.paused.mockResolvedValue(paused);
    mocks.insert.mockReturnValue({ values: mocks.values });
    mocks.values.mockReturnValue({ returning: mocks.returning });
    mocks.returning.mockResolvedValue([{ id: 41 }]);
    const dispatch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", dispatch);
    expect(await queueVideo(10)).toBe(41);
    expect(mocks.values).toHaveBeenCalledWith({ chapterId: 10 });
    expect(dispatch).toHaveBeenCalledTimes(paused ? 0 : 1);
  });
});
