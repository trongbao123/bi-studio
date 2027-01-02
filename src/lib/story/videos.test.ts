import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VisualFormat } from "./visual-format";
import { queueVideo } from "./videos";

const mocks = vi.hoisted(() => ({
  select: vi.fn(), paused: vi.fn(), insert: vi.fn(), values: vi.fn(), returning: vi.fn(),
  update: vi.fn(), set: vi.fn(), where: vi.fn(), heldReturning: vi.fn(), execute: vi.fn(),
}));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: mocks.paused }));
vi.mock("@/db", () => ({ db: () => ({ select: mocks.select, insert: mocks.insert, update: mocks.update }) }));
vi.mock("@/db/transaction", async () => {
  const { db } = await import("@/db");

  return { withReservedTransaction: (work: (connection: unknown) => unknown) => work({ ...db(), execute: async (query: unknown) => (await mocks.execute(query)) ?? [] }) };
});

/** Bản ghi video đang giữ vì liferewrite chưa qua cổng (`heldIds` rỗng = không có). */
function stubHeldRewrite(heldIds: number[]) {
  mocks.update.mockReturnValue({ set: mocks.set });
  mocks.set.mockReturnValue({ where: mocks.where });
  mocks.where.mockReturnValue({ returning: mocks.heldReturning });
  mocks.heldReturning.mockResolvedValue(heldIds.map((id) => ({ id })));
}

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
    stubHeldRewrite([]);
    if (paused === "unavailable") mocks.paused.mockRejectedValue(new Error("settings unavailable"));
    else mocks.paused.mockResolvedValue(paused);
    mocks.select.mockReturnValue({ from: () => ({ innerJoin: () => ({ where: async () => [{ channel: "chuyen-doi", genre: "Chuyện đời" }] }) }) });
    mocks.insert.mockReturnValue({ values: mocks.values });
    mocks.values.mockReturnValue({ returning: mocks.returning });
    mocks.returning.mockResolvedValue([{ id: 41 }]);
    const dispatch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", dispatch);
    expect(await queueVideo(10, { ownerApproval: true })).toBe(41);
    expect(mocks.values).toHaveBeenCalledWith({ chapterId: 10, visualFormat: VisualFormat.RADIO });
    expect(dispatch).toHaveBeenCalledTimes(paused ? 0 : 1);
  });
});

describe("duyệt lại chương chuyện có thật", () => {
  const trueLife = { key: "a", sources: ["https://a.vn/1"] };
  const textOf = (query: unknown) => new PgDialect().sqlToQuery(query as SQL).sql;

  function stubApproval() {
    vi.stubEnv("GITHUB_ACTIONS", "");
    mocks.paused.mockResolvedValue(true);
    stubHeldRewrite([]);
    mocks.insert.mockReturnValue({ values: mocks.values });
    mocks.values.mockReturnValue({ returning: mocks.returning });
    mocks.returning.mockResolvedValue([{ id: 41 }]);
  }

  it("AC-6: video mới mang dấu của video có dấu mới nhất, dù sau nó còn video không dấu", async () => {
    stubApproval();
    const owner = { channel: "chuyen-doi", genre: "Chuyện đời", trueLife };
    mocks.select.mockReturnValue({ from: () => ({ innerJoin: () => ({ where: async () => [owner] }) }) });

    await queueVideo(10, { ownerApproval: true });

    expect(mocks.values).toHaveBeenCalledWith({ chapterId: 10, visualFormat: VisualFormat.RADIO, meta: { trueLife } });
    const markQuery = textOf(mocks.select.mock.calls[0][0].trueLife);
    expect(markQuery).toContain("marked.chapter_id=$1 and marked.meta ? 'trueLife' order by marked.id desc limit 1");
  });

  it("AC-6: bản thay thế tuổi già giữ dấu của video gốc", async () => {
    stubApproval();
    const job = { state: "awaiting_approval", title: "Tên", content: "Lời kể", channel: "chuyen-doi", genre: "Chuyện đời" };
    mocks.execute.mockImplementation(async (query: unknown) => {
      const text = textOf(query);
      if (text.includes("sameApprovedVersion")) {
        return [job];
      }

      return text.startsWith("select id from videos") ? [{ id: 7 }] : [];
    });
    mocks.select.mockReturnValue({ from: () => ({ where: async () => [{ id: 7, meta: { trueLife } }] }) });

    await queueVideo(10, { ownerApproval: true });

    expect(mocks.values).toHaveBeenCalledWith(expect.objectContaining({ meta: expect.objectContaining({ trueLife }) }));
  });
});

describe("duyệt tay chương liferewrite đang giữ", () => {
  it("nhả đúng video đang giữ (bỏ cờ slimRewriting) thay vì tạo video trùng", async () => {
    vi.stubEnv("GITHUB_ACTIONS", "");
    vi.stubEnv("GH_REPO", "test/repo");
    vi.stubEnv("GH_TOKEN", "fixture-token");
    mocks.paused.mockResolvedValue(false);
    stubHeldRewrite([77]);
    const dispatch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", dispatch);
    expect(await queueVideo(10, { ownerApproval: true })).toBe(77);
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});
