import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { generateLifeElderCandidate } from "@/lib/story/life-elder-candidate";
import { rewriteLifeElderQueue } from "./life-elder-rewrite";

const mocks = vi.hoisted(() => ({ execute: vi.fn<(query: unknown) => Promise<unknown[]>>() }));
vi.mock("./life-elder-rewrite-store", () => ({
  stageLifeElderRewriteQueue: () => Promise.resolve(0), listLifeElderRewriteQueue: vi.fn(), markLifeElderRewriteFailure: vi.fn(), releaseLifeElderRewrite: vi.fn(), reserveLifeElderRewrite: vi.fn(),
  withLifeElderRewriteWorker: ({ work }: { work: (next: () => Promise<unknown>) => unknown }) => Promise.resolve(work(() => Promise.resolve({ chapterId: 40, claimToken: "1", source: { chapter: { id: 40 }, series: {}, videos: [] } }))),
}));
vi.mock("@/db/transaction", () => ({
  withReservedTransaction: (work: (connection: unknown) => unknown) => Promise.resolve(work({ execute: mocks.execute, update: () => ({ set: () => ({ where: () => Promise.resolve() }) }) })),
}));
vi.mock("@/lib/story/life-elder-candidate", () => ({ generateLifeElderCandidate: vi.fn() }));

it("AC-5 bản viết lại tuổi già lưu đúng mục tiêu đã dùng cùng lúc ghi truyện", async () => {
  vi.stubEnv("DATABASE_URL", "");
  const statements: { sql: string; params: unknown[] }[] = [];
  mocks.execute.mockImplementation(query => {
    const statement = new PgDialect().sqlToQuery(query as SQL);
    statements.push(statement);

    return Promise.resolve(statement.sql.includes("from life_elder_rewrites q join chapters") ? [{ chapter_id: 40 }] : []);
  });
  vi.mocked(generateLifeElderCandidate).mockResolvedValue({ content: "Truyện", title: "T", targetWords: 17000 } as never);

  await rewriteLifeElderQueue();

  const saved = statements.find(statement => statement.params.includes("lifeTargetWords:40"));
  expect(saved?.params).toContain(17000);
});
