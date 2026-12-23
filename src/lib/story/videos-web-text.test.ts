import { afterEach, describe, expect, it, vi } from "vitest";
import { dispatchRender } from "./videos";

const mocks = vi.hoisted(() => ({ awaiting: vi.fn() }));

vi.mock("@/lib/web-text/records", () => ({ isAwaitingWebText: mocks.awaiting }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("AC-1 chưa bắn render khi đang chờ chữ từ browser", () => {
  it.each([[true, 0], [false, 1]])("đang chờ=%s thì gọi GitHub %s lần", async (awaiting, calls) => {
    vi.stubEnv("GITHUB_ACTIONS", "");
    vi.stubEnv("GH_REPO", "test/repo");
    vi.stubEnv("GH_TOKEN", "fixture-token");
    mocks.awaiting.mockResolvedValue(awaiting);
    const fetched = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetched);
    await dispatchRender(9);
    expect(fetched).toHaveBeenCalledTimes(calls);
  });
});
