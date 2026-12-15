import { beforeEach, expect, it, vi } from "vitest";
import { generateLifeElderCandidate } from "@/lib/story/life-elder-candidate";
import { reserveLifeElderRewrite, stageLifeElderRewriteQueue } from "./life-elder-rewrite-store";
import { rewriteLifeElderQueue } from "./life-elder-rewrite";

/** The database allocator deliberately offers work beyond a single dispatch's budget. */
const dispatch = vi.hoisted(() => ({ reserve: vi.fn(), execute: vi.fn() }));
vi.mock("./life-elder-rewrite-store", () => ({ stageLifeElderRewriteQueue: vi.fn(async () => 0), reserveLifeElderRewrite: dispatch.reserve, listLifeElderRewriteQueue: vi.fn(), markLifeElderRewriteFailure: vi.fn(), withLifeElderRewriteWorker: vi.fn(async ({ work }) => work(dispatch.reserve)) }));
vi.mock("@/db/transaction", () => ({ withReservedTransaction: async (work: (connection: unknown) => unknown) => work({ execute: dispatch.execute }) }));
vi.mock("@/lib/story/life-elder-candidate", () => ({ generateLifeElderCandidate: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  dispatch.execute.mockResolvedValue([]);
  vi.mocked(generateLifeElderCandidate).mockRejectedValue(new Error("Fixture generation failed"));
  dispatch.reserve.mockImplementation(async () => {
    const count = vi.mocked(reserveLifeElderRewrite).mock.calls.length;
    expect(count).toBeLessThanOrEqual(2);
    return { chapterId: count, claimToken: String(count), source: { chapter: { id: count }, series: {}, videos: [] } };
  });
});

it("AC-5 one dispatch stops at two attempts even if the database keeps offering slots across VN midnight", async () => {
  const outcome = await rewriteLifeElderQueue();
  expect(reserveLifeElderRewrite).toHaveBeenCalledTimes(2);
  expect(generateLifeElderCandidate).toHaveBeenCalledTimes(2);
  expect(outcome.errors.map(error => error.chapterId)).toEqual([1, 2]);
});

 it("AC-5 scoped legacy IDs reach staging before any source is held", async () => {
  await rewriteLifeElderQueue({ videoIds: [99] });
  expect(stageLifeElderRewriteQueue).toHaveBeenCalledWith({ videoIds: [99] });
});

it("AC-2 an expired generation records the active slot and leaves the next slot available", async () => {
  const clock = vi.spyOn(Date, "now");
  const started = Date.now();
  vi.mocked(generateLifeElderCandidate).mockImplementationOnce(async () => {
    clock.mockReturnValue(started + 24 * 60 * 60_000);
    throw new Error("provider output must stay private");
  });
  try {
    const result = await rewriteLifeElderQueue();
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].message).toMatch(/ngân sách/u);
    expect(dispatch.reserve).toHaveBeenCalledTimes(1);
    expect(dispatch.execute).not.toHaveBeenCalled();
  } finally {
    clock.mockRestore();
  }
});
