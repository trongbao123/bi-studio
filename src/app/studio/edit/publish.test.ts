import { type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, expect, it, vi } from "vitest";
import { publishReviewedVideoAction, retryPublishAction } from "@/app/actions";

const publish = vi.hoisted(() => ({
  authorized: vi.fn(),
  dispatch: vi.fn(),
  draft: vi.fn(),
  lock: vi.fn(),
  where: vi.fn<(predicate: SQL) => { returning: () => Promise<unknown[]> }>(),
}));
vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: publish.authorized }));
vi.mock("@/lib/story/videos", () => ({ dispatchPublish: publish.dispatch }));
vi.mock("@/db", () => ({ db: () => ({ update: () => ({ set: () => ({ where: publish.where }) }) }) }));
vi.mock("@/db/transaction", () => ({
  withReservedTransaction: (run: (tx: unknown) => unknown) => run({
    execute: vi.fn(),
    select: () => ({ from: () => ({ where: () => Object.assign(publish.draft(), { for: publish.lock }) }) }),
    update: () => ({ set: () => ({ where: publish.where }) }),
  }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  publish.authorized.mockResolvedValue(true);
  publish.lock.mockResolvedValue([{ assets: { "long.mp4": 81 }, qc: {
    sourceAssetId: 81, score: 96, aiCoverage: 1, machinePass: true, editorialFloor: 94, decision: "publish", issues: [],
  } }]);
  publish.draft.mockImplementation(() => Promise.resolve([]));
  publish.where.mockReturnValue({ returning: async () => [] });
});

it("atomically checks the editor's reviewed export before reserving a publish", async () => {
  const result = await publishReviewedVideoAction({ videoId: 7, reviewedAssetId: 81 });
  const { sql, params } = new PgDialect().sqlToQuery(publish.where.mock.calls[0][0]);
  expect(sql).toContain("->>'long.mp4'");
  expect(params).toContain("81");
  expect(result.error).toBeTruthy();
  expect(publish.dispatch).not.toHaveBeenCalled();
});

it("does not require an editor revision on the original retry action", async () => {
  await retryPublishAction(7);
  const { sql } = new PgDialect().sqlToQuery(publish.where.mock.calls[0][0]);
  expect(sql).not.toContain("->>'long.mp4'");
});

it("rejects reviewed publication when the locked asset has a saved draft", async () => {
  publish.draft.mockImplementation(() => Promise.resolve([{
    value: { sourceAssetId: 81, ops: [{ type: "setGrade", shotId: "shot-1", grade: "night" }] },
  }]));
  const result = await publishReviewedVideoAction({ videoId: 7, reviewedAssetId: 81 });
  expect(result.error).toMatch(/Dựng lại hoặc hoàn tác nháp/);
  expect(publish.lock).toHaveBeenCalledWith("update");
  expect(publish.lock.mock.invocationCallOrder[0]).toBeLessThan(publish.draft.mock.invocationCallOrder[1]);
  expect(publish.where).not.toHaveBeenCalled();
  expect(publish.dispatch).not.toHaveBeenCalled();
});

it("ignores an earlier export's draft when reserving reviewed publication", async () => {
  publish.draft.mockImplementation(() => Promise.resolve([{
    value: { sourceAssetId: 80, ops: [{ type: "setGrade", shotId: "shot-1", grade: "night" }] },
  }]));
  await publishReviewedVideoAction({ videoId: 7, reviewedAssetId: 81 });
  expect(publish.where).toHaveBeenCalledOnce();
});

it("blocks retry and editor dispatch for stale QC on the same video", async () => {
  publish.lock.mockResolvedValue([{ assets: { "long.mp4": 81 }, qc: {
    sourceAssetId: 80, score: 98, aiCoverage: 1, machinePass: true, editorialFloor: 94, decision: "publish", issues: [],
  } }]);
  expect((await retryPublishAction(7)).error).toContain("QC");
  expect((await publishReviewedVideoAction({ videoId: 7, reviewedAssetId: 81 })).error).toContain("QC");
  expect(publish.dispatch).not.toHaveBeenCalled();
});
