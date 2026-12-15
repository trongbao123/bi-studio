import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setTimeout as delay } from "node:timers/promises";
import { setStudioAiPaused, studioAiPaused, waitForStudioAi } from "./studio-pause";

vi.mock("node:timers/promises", { spy: true });

const { lookup, upsert } = vi.hoisted(() => ({ lookup: vi.fn(), upsert: vi.fn() }));
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ where: lookup }) }),
    insert: () => ({ values: () => ({ onConflictDoUpdate: upsert }) }),
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DATABASE_URL", "postgres://fixture");
  vi.stubEnv("GITHUB_ACTIONS", "");
});
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

it("starts enabled for installations without a pause record and rejects unknown persisted values", async () => {
  lookup.mockResolvedValueOnce([]).mockResolvedValueOnce([{ value: "false" }]);
  expect(await studioAiPaused()).toBe(false);
  await expect(studioAiPaused()).rejects.toThrow();
});

it("persists the desired state on repeated commands", async () => {
  await setStudioAiPaused(true);
  await setStudioAiPaused(true);
  await setStudioAiPaused(false);
  expect(upsert.mock.calls.map(([conflict]) => conflict.set.value)).toEqual([true, true, false]);
});

it("rejects an interactive call immediately when paused", async () => {
  lookup.mockResolvedValueOnce([{ value: true }]);
  await expect(waitForStudioAi()).rejects.toThrow(/tạm ngưng/i);
});

it("resumes an Actions worker only after a fresh enabled read", async () => {
  vi.mocked(delay).mockResolvedValueOnce(undefined);
  vi.stubEnv("GITHUB_ACTIONS", "true");
  lookup.mockResolvedValueOnce([{ value: true }]).mockResolvedValueOnce([{ value: false }]);
  await expect(waitForStudioAi()).resolves.toBeUndefined();
  expect(lookup).toHaveBeenCalledTimes(2);
});
