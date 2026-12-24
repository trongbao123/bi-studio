import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rerenderAction } from "./actions";

const mocks = vi.hoisted(() => ({ set: vi.fn(), where: vi.fn(), dispatchRender: vi.fn() }));

vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: async () => false }));
vi.mock("next/cache", async (original) => ({ ...(await original<typeof import("next/cache")>()), revalidatePath: vi.fn() }));
vi.mock("@/lib/story/videos", async (load) => ({ ...(await load<typeof import("@/lib/story/videos")>()), dispatchRender: mocks.dispatchRender }));
vi.mock("@/db", () => ({
  db: () => {
    const selection = { from: () => selection, where: async () => [{ status: "failed", uploadStatus: "none", slimRewriting: false }] };
    return {
      select: () => selection,
      update: () => ({
        set: (values: unknown) => {
          mocks.set(values);
          return {
            where: (condition: unknown) => {
              mocks.where(condition);
              return { returning: async () => [{ id: 7 }] };
            },
          };
        },
      }),
    };
  },
}));

afterEach(() => vi.clearAllMocks());

describe("rerenderAction với video failed vì thiếu giọng", () => {
  it("đưa bộ đếm voiceFailStreak về 0 cùng lúc xếp hàng lại", async () => {
    const result = await rerenderAction(7);
    const values = mocks.set.mock.calls[0][0] as { status: string; meta: Parameters<PgDialect["sqlToQuery"]>[0] };
    const { params } = new PgDialect().sqlToQuery(values.meta);
    expect(result.error).toBeUndefined();
    expect(values.status).toBe("queued");
    expect(params.map(String).join("|")).toContain('"voiceFailStreak":0');
  });
});

describe("rerenderAction với video rendering mất nhịp tim", () => {
  it("cho xếp lại lượt rendering đã im quá 10 phút và không dựng tay", async () => {
    await rerenderAction(7);
    const condition = mocks.where.mock.calls[0][0] as Parameters<PgDialect["sqlToQuery"]>[0];
    const { sql, params } = new PgDialect().sqlToQuery(condition);

    expect(params).toContain("rendering");
    expect(sql).toMatch(/"updated_at" < /);
    expect(sql).toContain("manualEditLease");
  });
});
