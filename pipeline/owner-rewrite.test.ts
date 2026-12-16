import { beforeEach, describe, expect, it, vi } from "vitest";
import { rewriteFromOwnerFeedback } from "./owner-rewrite";
import { acceptOwnerRewrite, commitOwnerRewrite, releaseOwnerRewrite } from "@/lib/story/owner-feedback";
import { writeChapterStep } from "@/lib/story/service";
vi.mock("@/lib/story/owner-feedback", () => ({ acceptOwnerRewrite: vi.fn(), commitOwnerRewrite: vi.fn(async () => true), releaseOwnerRewrite: vi.fn(), ownerRewriteInstruction: { run: (_body: string, work: () => unknown) => work() } }));
vi.mock("@/lib/story/service", () => ({ writeChapterStep: vi.fn() }));
vi.mock("@/lib/story/prompts", () => ({ maxContinues: () => 2 }));
describe("owner feedback runner", () => {
  beforeEach(() => { vi.clearAllMocks(); });
  it("AC-owner overlapping worker cannot consume a newer note", async () => {
    vi.mocked(acceptOwnerRewrite).mockRejectedValueOnce(new Error("busy"));
    await expect(rewriteFromOwnerFeedback({ chapterId: 1, feedbackId: 3 })).rejects.toThrow();
    expect(writeChapterStep).not.toHaveBeenCalled();
  });
  it("AC-owner rejects stale feedback before writing", async () => {
    vi.mocked(acceptOwnerRewrite).mockResolvedValue(null);
    await expect(rewriteFromOwnerFeedback({ chapterId: 1, feedbackId: 2 })).rejects.toThrow();
    expect(writeChapterStep).not.toHaveBeenCalled();
  });
  it("AC-owner reuses start/continue/finish and preserves manual review", async () => {
    vi.mocked(acceptOwnerRewrite).mockResolvedValue({ targetWords: 4000, body: "Góp ý", source: { id: 1 } as never, token: "claim" });
    vi.mocked(writeChapterStep).mockResolvedValueOnce({ enough: false } as never).mockResolvedValueOnce({ enough: true } as never).mockResolvedValueOnce({ blocked: false } as never);
    await rewriteFromOwnerFeedback({ chapterId: 1, feedbackId: 2 });
    expect(writeChapterStep).toHaveBeenNthCalledWith(1, 1, "start");
    expect(writeChapterStep).toHaveBeenNthCalledWith(2, 1, "continue");
    expect(writeChapterStep).toHaveBeenNthCalledWith(3, 1, "finish");
    expect(commitOwnerRewrite).toHaveBeenCalledOnce();
  });
  it("AC-owner releases claim without committing when writer fails", async () => {
    vi.mocked(acceptOwnerRewrite).mockResolvedValue({ targetWords: 4000, body: "Góp ý", source: { id: 1 } as never, token: "claim" });
    vi.mocked(writeChapterStep).mockRejectedValue(new Error("writer failed"));
    await expect(rewriteFromOwnerFeedback({ chapterId: 1, feedbackId: 2 })).rejects.toThrow("writer failed");
    expect(commitOwnerRewrite).not.toHaveBeenCalled();
    expect(releaseOwnerRewrite).toHaveBeenCalledWith(1, "claim");
  });
});

describe("TOKEN-METER cổng lượt viết chương ở lệnh viết lại theo góp ý", () => {
  it("hết suất: không gọi AI, trả claim, thoát sạch không ném", async () => {
    const quota = await import("@/lib/ai/chapter-write-quota");
    vi.spyOn(quota, "tryReserveChapterWrite").mockResolvedValue(null);
    vi.mocked(acceptOwnerRewrite).mockResolvedValue({ targetWords: 4000, body: "Góp ý", source: { id: 1 } as never, token: "claim" });
    await expect(rewriteFromOwnerFeedback({ chapterId: 1, feedbackId: 2 })).resolves.toBeUndefined();
    expect(writeChapterStep).not.toHaveBeenCalled();
    expect(commitOwnerRewrite).not.toHaveBeenCalled();
    expect(releaseOwnerRewrite).toHaveBeenCalledWith(1, "claim");
  });
});
