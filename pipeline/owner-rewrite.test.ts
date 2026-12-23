import { beforeEach, describe, expect, it, vi } from "vitest";
import { rewriteFromOwnerFeedback } from "./owner-rewrite";
import { acceptOwnerRewrite, commitOwnerRewrite, releaseOwnerRewrite } from "@/lib/story/owner-feedback";
import { writeChapterStep } from "@/lib/story/service";
vi.mock("@/lib/story/owner-feedback", () => ({ acceptOwnerRewrite: vi.fn(), commitOwnerRewrite: vi.fn(async () => true), releaseOwnerRewrite: vi.fn(), ownerRewriteInstruction: { run: (context: unknown, work: () => unknown) => { contexts.push(context); return work(); } } }));
const contexts = vi.hoisted(() => [] as unknown[]);
vi.mock("@/lib/story/service", () => ({ writeChapterStep: vi.fn() }));
vi.mock("@/lib/story/prompts", () => ({ maxContinues: () => 2 }));
const claimed = { targetWords: 4000, body: "Góp ý", source: { id: 1 } as never, token: "claim" };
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

describe("REWRITE-KEEP-BEST bản dưới ngưỡng vẫn được giữ chờ chủ kênh duyệt", () => {
  it("AC-1 Doctor dưới ngưỡng: commit bản nháp ở trạng thái blocked kèm lý do, không ném, không nhả claim", async () => {
    vi.mocked(acceptOwnerRewrite).mockResolvedValue(claimed);
    const reason = "Script Doctor chấm 69/100 (dưới 80) sau 4 lượt chấm — chờ chủ kênh duyệt";
    vi.mocked(writeChapterStep).mockResolvedValueOnce({ enough: true } as never).mockResolvedValueOnce({ blocked: true, warning: reason, openingGate: { status: "blocked", reason } } as never);
    await expect(rewriteFromOwnerFeedback({ chapterId: 1, feedbackId: 2 })).resolves.toBeUndefined();
    expect(commitOwnerRewrite).toHaveBeenCalledOnce();
    const committed = vi.mocked(commitOwnerRewrite).mock.calls[0][2];
    expect(committed.openingGate).toEqual({ status: "blocked", reason });
    expect(releaseOwnerRewrite).not.toHaveBeenCalled();
  });

  it("AC-1 chỉ có warning, chưa có cổng: ghi cổng blocked với lý do là warning", async () => {
    vi.mocked(acceptOwnerRewrite).mockResolvedValue(claimed);
    vi.mocked(writeChapterStep).mockResolvedValueOnce({ enough: true } as never).mockResolvedValueOnce({ warning: "Điểm 75", openingGate: null } as never);
    await rewriteFromOwnerFeedback({ chapterId: 1, feedbackId: 2 });
    const committed = vi.mocked(commitOwnerRewrite).mock.calls[0][2];
    expect(committed.openingGate).toEqual({ status: "blocked", reason: "Điểm 75" });
  });

  it("AC-1 commit bị từ chối (claim/nguồn đổi) vẫn ném và nhả claim", async () => {
    vi.mocked(acceptOwnerRewrite).mockResolvedValue(claimed);
    vi.mocked(commitOwnerRewrite).mockResolvedValueOnce(false);
    vi.mocked(writeChapterStep).mockResolvedValueOnce({ enough: true } as never).mockResolvedValueOnce({ blocked: true, warning: "x", openingGate: { status: "blocked", reason: "x" } } as never);
    await expect(rewriteFromOwnerFeedback({ chapterId: 1, feedbackId: 2 })).rejects.toThrow();
    expect(releaseOwnerRewrite).toHaveBeenCalledWith(1, "claim");
  });
});

describe("AC-5 lượt viết lại mang mục tiêu đã nhận", () => {
  it("ngữ cảnh viết lại có targetWords của claim", async () => {
    const quota = await import("@/lib/ai/chapter-write-quota");
    vi.spyOn(quota, "tryReserveChapterWrite").mockResolvedValue({} as never);
    vi.spyOn(quota, "withChapterWriteSlot").mockImplementation((_slot, work) => work());
    vi.mocked(acceptOwnerRewrite).mockResolvedValue(claimed);
    vi.mocked(writeChapterStep).mockResolvedValueOnce({ enough: true } as never).mockResolvedValueOnce({ blocked: false } as never);
    await rewriteFromOwnerFeedback({ chapterId: 1, feedbackId: 2 });
    expect(contexts.at(-1)).toMatchObject({ targetWords: 4000 });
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
