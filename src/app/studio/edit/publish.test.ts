import { type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, expect, it, vi } from "vitest";
import { publishReviewedVideoAction, retryPublishAction } from "@/app/actions";

const publish = vi.hoisted(() => ({
  authorized: vi.fn(),
  dispatch: vi.fn(),
  where: vi.fn<(predicate: SQL) => { returning: () => Promise<unknown[]> }>(),
}));
vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: publish.authorized }));
vi.mock("@/lib/story/videos", () => ({ dispatchPublish: publish.dispatch }));
vi.mock("@/db", () => ({ db: () => ({ update: () => ({ set: () => ({ where: publish.where }) }) }) }));

beforeEach(() => {
  vi.resetAllMocks();
  publish.authorized.mockResolvedValue(true);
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
