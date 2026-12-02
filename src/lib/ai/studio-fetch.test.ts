import { afterEach, expect, it, vi } from "vitest";
import { fetchClaudeLimits } from "./claude-limits";
import { studioAiFetch } from "./studio-fetch";

const pause = vi.hoisted(() => ({ wait: vi.fn(), paused: vi.fn() }));
vi.mock("@/lib/ai/studio-pause", () => ({ waitForStudioAi: pause.wait, studioAiPaused: pause.paused }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("does not dispatch metered transport while paused, then forwards exactly once", async () => {
  let continueRequest!: () => void;
  pause.wait.mockReturnValueOnce(new Promise<void>((resolve) => { continueRequest = resolve; }));
  const upstream = vi.fn().mockResolvedValue(new Response("payload"));
  vi.stubGlobal("fetch", upstream);
  const url = "https://example.test/generate";
  const init = { method: "POST", body: "prompt" };
  const pending = studioAiFetch(url, init);
  expect(pause.wait).toHaveBeenCalledOnce();
  expect(upstream).not.toHaveBeenCalled();
  continueRequest();
  expect(await (await pending).text()).toBe("payload");
  expect(upstream).toHaveBeenCalledExactlyOnceWith(url, init);
});

it("keeps read-only Claude usage lookup available without a metered fallback while paused", async () => {
  const upstream = vi.fn().mockResolvedValueOnce(new Response(null, { status: 403 }));
  vi.stubGlobal("fetch", upstream);
  pause.paused.mockResolvedValueOnce(true);
  expect(await fetchClaudeLimits("fixture-token")).toEqual([]);
  expect(upstream).toHaveBeenCalledOnce();
  expect(upstream.mock.calls[0][0]).toContain("/api/oauth/usage");
});
