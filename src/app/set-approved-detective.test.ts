import { beforeEach, describe, expect, it, vi } from "vitest";
import { setApprovedAction } from "./actions";

const mocks = vi.hoisted(() => ({ queueVideo: vi.fn(), updateTag: vi.fn(), revalidatePath: vi.fn() }));

vi.mock("@/lib/prompts/store", async (load) => ({ ...(await load<typeof import("@/lib/prompts/store")>()), ensurePromptPack: async () => undefined }));
vi.mock("next/cache", async (load) => ({ ...(await load<typeof import("next/cache")>()), updateTag: mocks.updateTag, revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/story/videos", async (load) => ({ ...(await load<typeof import("@/lib/story/videos")>()), queueVideo: mocks.queueVideo }));
vi.mock("@/db", () => {
  const selection = { from: () => selection, innerJoin: () => selection, where: async () => [{ content: "Lời kể", factIssues: null, openingGate: null, genre: "Trinh thám", channel: "trinh-tham" }] };

  return { db: () => ({ select: () => selection }) };
});

beforeEach(() => vi.clearAllMocks());

describe("duyệt chương trinh thám trên web", () => {
  it("gọi máy dựng hỏng thì vẫn làm mới trang và vẫn báo lỗi", async () => {
    mocks.queueVideo.mockRejectedValue(new Error("Đã duyệt nhưng chưa gọi được máy dựng."));

    const state = await setApprovedAction(10, true);

    expect(state.error).toContain("chưa gọi được máy dựng");
    expect(mocks.updateTag).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(1);
  });

  it("câu báo đúng cả khi video đã có sẵn", async () => {
    mocks.queueVideo.mockResolvedValue(77);

    const state = await setApprovedAction(10, true);

    expect(state.ok).toContain("giữ nguyên");
  });
});
