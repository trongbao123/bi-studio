import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ paused: vi.fn(), reserveAndDispatch: vi.fn() }));

vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: mocks.paused }));
vi.mock("@/../pipeline/render-dispatch", () => ({ dispatchNextRender: mocks.reserveAndDispatch }));

import { dispatchStudioRender } from "./dispatch-render";

describe("dispatchStudioRender (tôn trọng tạm dừng AI và giữ chỗ render như daily)", () => {
  beforeEach(() => {
    mocks.paused.mockReset().mockResolvedValue(false);
    mocks.reserveAndDispatch.mockReset().mockResolvedValue(7);
  });

  it("không tạm dừng → giữ chỗ cho đúng video rồi dispatch, trả true", async () => {
    expect(await dispatchStudioRender(7)).toBe(true);
    expect(mocks.reserveAndDispatch).toHaveBeenCalledWith({ resumeId: 7 });
  });

  it("Studio đang tạm dừng AI → không dispatch, trả false", async () => {
    mocks.paused.mockResolvedValue(true);
    expect(await dispatchStudioRender(7)).toBe(false);
    expect(mocks.reserveAndDispatch).not.toHaveBeenCalled();
  });

  it("không đọc được trạng thái tạm dừng → coi như đang dừng (giống queueVideo)", async () => {
    mocks.paused.mockRejectedValue(new Error("db"));
    expect(await dispatchStudioRender(7)).toBe(false);
  });

  it("hết chỗ render hoặc GitHub từ chối (dispatchNextRender trả null) → false để nhả khoá, thử lại sau", async () => {
    mocks.reserveAndDispatch.mockResolvedValue(null);
    expect(await dispatchStudioRender(7)).toBe(false);
  });
});
