import { beforeEach, describe, expect, it, vi } from "vitest";
import { scanTrendsAction } from "./actions";

const mocks = vi.hoisted(() => ({
  isStudioAuthorized: vi.fn(),
  studioAiPaused: vi.fn(),
  dispatchTrends: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: mocks.studioAiPaused }));
vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: mocks.isStudioAuthorized }));
vi.mock("@/lib/story/videos", () => ({ dispatchTrends: mocks.dispatchTrends }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath, revalidateTag: mocks.revalidateTag }));

beforeEach(() => vi.resetAllMocks());

describe("scanTrendsAction", () => {
  it("requires an authorized owner before dispatching the shared scan", async () => {
    mocks.isStudioAuthorized.mockResolvedValue(false);
    expect(await scanTrendsAction()).toEqual({ error: "Cần đăng nhập." });
    expect(mocks.dispatchTrends).not.toHaveBeenCalled();
  });

  it("does not dispatch the shared scan during the global pause", async () => {
    mocks.isStudioAuthorized.mockResolvedValue(true);
    mocks.studioAiPaused.mockResolvedValue(true);
    const action = await scanTrendsAction();
    expect(action.error).toContain("AI đang tạm dừng");
    expect(mocks.dispatchTrends).not.toHaveBeenCalled();
  });

  it("dispatches the shared scan once and refreshes its view after acceptance", async () => {
    mocks.isStudioAuthorized.mockResolvedValue(true);
    mocks.studioAiPaused.mockResolvedValue(false);
    mocks.dispatchTrends.mockResolvedValue(true);
    expect(await scanTrendsAction()).toHaveProperty("ok");
    expect(mocks.dispatchTrends).toHaveBeenCalledExactlyOnceWith();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trends");
  });
});
