import { beforeEach, describe, expect, it, vi } from "vitest";
import { PromptPackError } from "@/lib/prompts/errors";
import { loadWebWriterBoard } from "./web-writer-board";

const mocks = vi.hoisted(() => ({ ensure: vi.fn<() => Promise<unknown>>() }));

vi.mock("@/lib/prompts/store", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/prompts/store")>()), ensurePromptPack: mocks.ensure }));
vi.mock("./web-writer-log", () => ({ readWebWriteLog: () => Promise.resolve([]) }));
vi.mock("./web-writer", () => ({ listWebWriteCandidates: () => Promise.resolve([]) }));
vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: () => Promise.resolve([]) }) }) }) }));

beforeEach(() => vi.resetAllMocks());

describe("trang theo dõi khi kho prompt thiếu khoá", () => {
  it("vẫn trả bảng theo dõi, chỉ phần soi câu chữ báo lỗi", async () => {
    mocks.ensure.mockRejectedValue(new PromptPackError("Kho prompt không hợp lệ — thiếu khoá: life.endings", { missing: ["life.endings"] }));

    const board = await loadWebWriterBoard();

    expect(board.active).toEqual([]);
    expect(board.staleWording).toEqual([]);
    expect(board.wordingCheckFailure).toContain("life.endings");
  });

  it("kho đủ khoá thì không báo lỗi", async () => {
    mocks.ensure.mockResolvedValue({});

    await expect(loadWebWriterBoard()).resolves.toMatchObject({ wordingCheckFailure: null });
  });
});
