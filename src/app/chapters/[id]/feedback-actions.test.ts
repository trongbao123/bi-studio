import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveChapterFeedbackAction, rewriteChapterWithFeedbackAction } from "./feedback-actions";

const mocks = vi.hoisted(() => ({ authorized: vi.fn(), insert: vi.fn(), dispatch: vi.fn(), rows: vi.fn() }));
vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: mocks.authorized }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: async () => false }));
vi.mock("@/lib/story/videos", () => ({ dispatchCommand: mocks.dispatch }));
vi.mock("@/db", () => ({ db: () => {
  const query = { from: () => query, where: () => query, orderBy: () => query, limit: mocks.rows };
  return { select: () => query, insert: () => ({ values: mocks.insert }) };
} }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.authorized.mockResolvedValue(true);
  mocks.rows.mockResolvedValue([{ id: 12, content: "existing script" }]);
  mocks.dispatch.mockResolvedValue(true);
});

describe("owner feedback actions", () => {
  it("AC-feedback rejects unauthorized feedback before persistence", async () => {
    mocks.authorized.mockResolvedValue(false);
    expect(await saveChapterFeedbackAction({ chapterId: 7, body: "Rewrite ending" })).toMatchObject({ ok: false });
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it.each(["", "   "])("AC-feedback rejects blank feedback %j", async (body) => {
    expect(await saveChapterFeedbackAction({ chapterId: 7, body })).toMatchObject({ ok: false });
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it("AC-feedback rejects guidance exceeding 4000 characters", async () => {
    expect(await saveChapterFeedbackAction({ chapterId: 7, body: "x".repeat(4001) })).toMatchObject({ ok: false });
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it("AC-feedback stores trimmed feedback", async () => {
    expect(await saveChapterFeedbackAction({ chapterId: 7, body: "  Rewrite ending  " })).toMatchObject({ ok: true });
    expect(mocks.insert).toHaveBeenCalledWith({ chapterId: 7, body: "Rewrite ending" });
  });
  it("AC-rewrite dispatches the selected feedback identity", async () => {
    expect(await rewriteChapterWithFeedbackAction({ chapterId: 7 })).toMatchObject({ ok: true });
    expect(mocks.dispatch).toHaveBeenCalledWith("ownerrewrite:7+12");
  });
  it("AC-rewrite refuses an absent unused feedback", async () => {
    mocks.rows.mockResolvedValue([]);
    expect(await rewriteChapterWithFeedbackAction({ chapterId: 7 })).toMatchObject({ ok: false });
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });
  it("AC-rewrite reports dispatch refusal", async () => {
    mocks.dispatch.mockResolvedValue(false);
    expect(await rewriteChapterWithFeedbackAction({ chapterId: 7 })).toMatchObject({ ok: false });
  });
});
