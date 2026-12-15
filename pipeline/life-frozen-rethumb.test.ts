import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, expect, it, vi } from "vitest";
import { lifeRethumb } from "./life-rethumb";

/** All destructive work stays outside the frozen-original guard. */
const source = vi.hoisted(() => ({ read: vi.fn(), leaseQuery: vi.fn(), release: vi.fn(), upload: vi.fn(), generate: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: source.read }) }) }) }));
vi.mock("@/db/transaction", () => ({ withReservedTransaction: (work: (connection: unknown) => unknown) => work({ execute: source.leaseQuery }) }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/ai", () => ({ textProvider: () => ({ generateJson: source.generate }) }));
vi.mock("./release", () => ({ ensureRelease: source.release, uploadAsset: source.upload }));
vi.mock("./render", () => ({ lifeThumbnails: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  source.leaseQuery.mockReset().mockResolvedValue([]);
});

it.each(["pending", "generating", "awaiting_approval", "conflict", "failed", "superseded"])("AC-5 freezes original thumbnail assets in %s", async state => {
  source.read.mockResolvedValue([{ id: 1, chapterId: 2, meta: { slimRewriting: true, elderRewriteState: state } }]);
  await expect(lifeRethumb(1)).rejects.toThrow(/giữ|đóng băng/);
  const lease = new PgDialect().sqlToQuery(source.leaseQuery.mock.calls[0][0]);
  expect(lease.sql).toContain("pg_advisory_xact_lock");
  expect(lease.params).toEqual([1984121502, 1]);
  expect(source.generate).not.toHaveBeenCalled();
  expect(source.release).not.toHaveBeenCalled();
  expect(source.upload).not.toHaveBeenCalled();
});

it("AC-5 immutable snapshot protects an original even if its current hold flag is missing", async () => {
  source.leaseQuery.mockResolvedValueOnce([]).mockResolvedValueOnce([{ original: 1 }]);
  await expect(lifeRethumb(1)).rejects.toThrow("Video gốc đã đóng băng");
  expect(source.read).not.toHaveBeenCalled();
  expect(source.generate).not.toHaveBeenCalled();
  expect(source.upload).not.toHaveBeenCalled();
});
