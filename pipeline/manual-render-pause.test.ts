import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderVideo } from "./render";
import { runManualEdlRender } from "./manual-render";

const mocks = vi.hoisted(() => ({
  paused: vi.fn(),
  waitForAi: vi.fn(),
  editor: vi.fn(),
  transaction: vi.fn(),
  db: vi.fn(),
}));

vi.mock("@/lib/ai/studio-pause", () => ({
  studioAiPaused: mocks.paused,
  waitForStudioAi: mocks.waitForAi,
}));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/db", () => ({ db: mocks.db }));
vi.mock("@/db/transaction", () => ({ withReservedTransaction: mocks.transaction }));
vi.mock("@/lib/crew/edl-draft", () => ({ loadManualEditorVideo: mocks.editor }));

afterEach(() => vi.resetAllMocks());

describe("one-shot manual render admission", () => {
  it("keeps the invocation open before claiming and checks the same queued edit on resume", async () => {
    mocks.paused.mockResolvedValue(true);
    let resume = () => {};
    mocks.waitForAi.mockImplementation(() => new Promise<void>((resolve) => { resume = resolve; }));
    mocks.editor.mockResolvedValue(null);
    const rowLock = vi.fn().mockResolvedValue([]);
    const where = vi.fn<(predicate: SQL) => { for: typeof rowLock }>().mockReturnValue({ for: rowLock });
    const transaction = { select: () => ({ from: () => ({ where }) }) };
    mocks.transaction.mockImplementation(async (claim) => claim(transaction));

    const completed = vi.fn();
    const run = runManualEdlRender({ videoId: 7, jobId: 20 }).then(completed);
    await vi.waitFor(() => expect(mocks.waitForAi).toHaveBeenCalledOnce());
    expect(completed).not.toHaveBeenCalled();
    expect(mocks.editor).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();

    resume();
    await run;
    expect(mocks.editor).toHaveBeenCalledExactlyOnceWith(7);
    expect(mocks.transaction).toHaveBeenCalledOnce();
    const lockPredicates = where.mock.calls.map(([predicate]) => new PgDialect().sqlToQuery(predicate).params);
    expect(lockPredicates).toEqual([[7], [7, 20]]);
  });

  it("waits for AI on explicit whole-video rerender admission", async () => {
    mocks.paused.mockResolvedValue(true);
    mocks.waitForAi.mockRejectedValue(new Error("pause admission unavailable"));
    await expect(renderVideo(7, { waitIfPaused: true })).rejects.toThrow("pause admission unavailable");
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("keeps the queue untouched if admission fails", async () => {
    mocks.paused.mockResolvedValue(true);
    mocks.waitForAi.mockRejectedValue(new Error("Studio đang tạm ngưng AI"));
    await expect(runManualEdlRender({ videoId: 7, jobId: 20 })).rejects.toThrow("Studio đang tạm ngưng AI");
    expect(mocks.editor).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
