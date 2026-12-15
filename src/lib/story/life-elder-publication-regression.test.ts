import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it, vi } from "vitest";
import { reserveVideoPublish } from "@/lib/studio-publish";

/** Capture the actual atomic claim predicate, including member chapters. */
const reservation = vi.hoisted(() => ({ execute: vi.fn(), predicate: vi.fn(), dispatch: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: async () => ({ pass: 80 }) }));
vi.mock("@/lib/story/videos", () => ({ dispatchPublish: reservation.dispatch }));
vi.mock("@/db/transaction", () => ({ withReservedTransaction: (work: (connection: unknown) => unknown) => work({
  execute: reservation.execute,
  select: () => ({ from: () => ({ where: () => Object.assign(Promise.resolve([]), { for: async () => [{ assets: { "long.mp4": 1 }, qc: { sourceAssetId: 1, machinePass: true, ownerOverride: true, decision: "publish" } }] }) }) }),
  update: () => ({ set: () => ({ where: (predicate: unknown) => { reservation.predicate(predicate); return { returning: async () => [] }; } }) }),
}) }));

it("AC-5 manual upload claim checks frozen member chapters of compilations under the stage lock", async () => {
  await expect(reserveVideoPublish({ videoId: 3 })).rejects.toThrow();
  const query = new PgDialect().sqlToQuery(reservation.predicate.mock.calls[0][0]);
  expect(query.sql).toContain("compilation");
  expect(query.sql).toContain("videoIds");
  expect(query.sql).toContain("life_elder_rewrites");
  expect(query.sql).toContain("source");
  expect(query.sql).toContain("conflict");
  expect(query.sql).toContain("failed");
  expect(reservation.execute).toHaveBeenCalled();
  const lock = new PgDialect().sqlToQuery(reservation.execute.mock.calls[0][0]);
  expect(lock.sql).toContain("pg_advisory_xact_lock");
  expect(reservation.dispatch).not.toHaveBeenCalled();
});
