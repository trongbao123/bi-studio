import { beforeEach, expect, it, vi } from "vitest";
import { generateLifeElderCandidate } from "@/lib/story/life-elder-candidate";
import { markLifeElderRewriteFailure, releaseLifeElderRewrite, reserveLifeElderRewrite, stageLifeElderRewriteQueue } from "./life-elder-rewrite-store";
import { rewriteLifeElderQueue } from "./life-elder-rewrite";
import * as quota from "@/lib/ai/chapter-write-quota";

/** The database allocator deliberately offers work beyond a single dispatch's budget. */
const dispatch = vi.hoisted(() => ({ reserve: vi.fn(), execute: vi.fn() }));
vi.mock("./life-elder-rewrite-store", () => ({ stageLifeElderRewriteQueue: vi.fn(async () => 0), reserveLifeElderRewrite: dispatch.reserve, listLifeElderRewriteQueue: vi.fn(), markLifeElderRewriteFailure: vi.fn(), releaseLifeElderRewrite: vi.fn(), withLifeElderRewriteWorker: vi.fn(async ({ work }) => work(dispatch.reserve)) }));
vi.mock("@/db/transaction", () => ({ withReservedTransaction: async (work: (connection: unknown) => unknown) => work({ execute: dispatch.execute }) }));
vi.mock("@/lib/story/life-elder-candidate", () => ({ generateLifeElderCandidate: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("DATABASE_URL", "");
  dispatch.execute.mockResolvedValue([]);
  vi.mocked(generateLifeElderCandidate).mockRejectedValue(new Error("Fixture generation failed"));
  dispatch.reserve.mockImplementation(async () => {
    const count = vi.mocked(reserveLifeElderRewrite).mock.calls.length;
    expect(count).toBeLessThanOrEqual(1);
    return { chapterId: count, claimToken: String(count), source: { chapter: { id: count }, series: {}, videos: [] } };
  });
});

it("AC-5 one dispatch stops at one attempt even if the database keeps offering slots across VN midnight", async () => {
  const outcome = await rewriteLifeElderQueue();
  expect(reserveLifeElderRewrite).toHaveBeenCalledTimes(1);
  expect(generateLifeElderCandidate).toHaveBeenCalledTimes(1);
  expect(outcome.errors.map(error => error.chapterId)).toEqual([1]);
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

it("AC-1 logs a database error code without exposing the failed query or its parameters", async () => {
  const sensitive = "private candidate or connection string";
  const cause = Object.assign(new Error(sensitive), { code: "23505" });
  vi.mocked(generateLifeElderCandidate).mockRejectedValue(new Error(sensitive, { cause }));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const result = await rewriteLifeElderQueue();
    expect(result.errors[0].message).toContain("23505");
    expect(JSON.stringify(log.mock.calls)).not.toContain(sensitive);
    expect(JSON.stringify(log.mock.calls)).toContain("23505");
  } finally {
    log.mockRestore();
  }
});

it("AC-2 cancels a running AI call and records the last grade without consuming another slot", async () => {
  vi.useFakeTimers();
  try {
    vi.mocked(generateLifeElderCandidate).mockImplementationOnce(({ signal, onProgress }) => {
      onProgress?.({ stage: "story-architect", lastDoctorScore: 75 });
      return new Promise((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason), { once: true }));
    });
    const pending = rewriteLifeElderQueue();
    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
    const result = await pending;
    expect(result.errors).toEqual([expect.objectContaining({ stage: "story-architect", lastDoctorScore: 75, message: expect.stringContaining("ngân sách") })]);
    expect(dispatch.reserve).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

it("TOKEN-METER hết suất chương trong ngày: không giữ nguồn, không gọi AI", async () => {
  vi.spyOn(quota, "chapterWritesRemain").mockResolvedValueOnce(false);
  const outcome = await rewriteLifeElderQueue();
  expect(reserveLifeElderRewrite).not.toHaveBeenCalled();
  expect(generateLifeElderCandidate).not.toHaveBeenCalled();
  expect(outcome.errors).toEqual([]);
});

it("TOKEN-METER suất đầy giữa lúc kiểm và giữ: trả nguồn về hàng đợi, không ghi lượt hỏng, không gọi AI", async () => {
  vi.spyOn(quota, "tryReserveChapterWrite").mockResolvedValueOnce(null);
  const outcome = await rewriteLifeElderQueue();
  expect(generateLifeElderCandidate).not.toHaveBeenCalled();
  expect(releaseLifeElderRewrite).toHaveBeenCalledTimes(1);
  expect(markLifeElderRewriteFailure).not.toHaveBeenCalled();
  expect(outcome.errors).toEqual([]);
});

it("TOKEN-METER lỗi trước khi AI chạy thì hoàn suất, nhờ vậy 2 chương khác vẫn giữ được chỗ", async () => {
  await rewriteLifeElderQueue();
  expect(await quota.tryReserveChapterWrite(2)).not.toBeNull();
  expect(await quota.tryReserveChapterWrite(3)).not.toBeNull();
});
