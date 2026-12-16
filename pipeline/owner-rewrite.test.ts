import { beforeEach, describe, expect, it, vi } from "vitest";
import { rewriteFromOwnerFeedback } from "./owner-rewrite";
import { acceptOwnerRewrite, holdOwnerRewrite } from "@/lib/story/owner-feedback";
import { writeChapterStep } from "@/lib/story/service";
vi.mock("@/lib/story/owner-feedback", () => ({ acceptOwnerRewrite: vi.fn(), holdOwnerRewrite: vi.fn() }));
vi.mock("@/lib/story/service", () => ({ writeChapterStep: vi.fn() }));
vi.mock("@/lib/story/prompts", () => ({ maxContinues: () => 2 }));
describe("owner feedback runner", () => {
  beforeEach(() => vi.clearAllMocks());
  it("AC-owner rejects stale feedback before writing", async () => {
    vi.mocked(acceptOwnerRewrite).mockResolvedValue(null);
    await expect(rewriteFromOwnerFeedback({ chapterId: 1, feedbackId: 2 })).rejects.toThrow();
    expect(writeChapterStep).not.toHaveBeenCalled();
  });
  it("AC-owner reuses start/continue/finish and preserves manual review", async () => {
    vi.mocked(acceptOwnerRewrite).mockResolvedValue({ targetWords: 4000 });
    vi.mocked(writeChapterStep).mockResolvedValueOnce({ enough: false } as never).mockResolvedValueOnce({ enough: true } as never).mockResolvedValueOnce({ blocked: false } as never);
    await rewriteFromOwnerFeedback({ chapterId: 1, feedbackId: 2 });
    expect(writeChapterStep).toHaveBeenNthCalledWith(1, 1, "start");
    expect(writeChapterStep).toHaveBeenNthCalledWith(2, 1, "continue");
    expect(writeChapterStep).toHaveBeenNthCalledWith(3, 1, "finish");
    expect(holdOwnerRewrite).toHaveBeenCalledWith(1);
  });
  it("AC-owner keeps hold when writer fails", async () => {
    vi.mocked(acceptOwnerRewrite).mockResolvedValue({ targetWords: 4000 });
    vi.mocked(writeChapterStep).mockRejectedValue(new Error("writer failed"));
    await expect(rewriteFromOwnerFeedback({ chapterId: 1, feedbackId: 2 })).rejects.toThrow("writer failed");
    expect(holdOwnerRewrite).toHaveBeenCalledWith(1);
  });
});
