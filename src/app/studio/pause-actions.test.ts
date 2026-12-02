import { beforeEach, describe, expect, it, vi } from "vitest";
import { setStudioAiPauseAction } from "./pause-actions";

const { authorized, setPaused, revalidatePath } = vi.hoisted(() => ({
  authorized: vi.fn(),
  setPaused: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: authorized }));
vi.mock("@/lib/ai/studio-pause", () => ({ setStudioAiPaused: setPaused }));
vi.mock("next/cache", () => ({ revalidatePath }));

beforeEach(() => {
  vi.resetAllMocks();
  authorized.mockResolvedValue(true);
});

describe("Studio pause operator action", () => {
  it("requires authorization before any write or cache invalidation", async () => {
    authorized.mockResolvedValue(false);
    expect(await setStudioAiPauseAction(true)).toEqual({ error: "Cần đăng nhập." });
    expect(setPaused).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([null, 0, "false", { paused: true }])("rejects malformed desired state %j", async (input) => {
    expect(await setStudioAiPauseAction(input)).toEqual({ error: "Trạng thái AI không hợp lệ." });
    expect(setPaused).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("retries the desired state without toggling and refreshes all Studio routes", async () => {
    await expect(setStudioAiPauseAction(true)).resolves.toHaveProperty("ok");
    await expect(setStudioAiPauseAction(true)).resolves.toHaveProperty("ok");
    await expect(setStudioAiPauseAction(false)).resolves.toHaveProperty("ok");
    expect(setPaused.mock.calls).toEqual([[true], [true], [false]]);
    expect(revalidatePath.mock.calls).toEqual(Array.from({ length: 3 }, () => ["/studio", "layout"]));
  });

  it("keeps a persistence failure private and does not refresh stale state", async () => {
    setPaused.mockRejectedValue(new Error("private database connection details"));
    expect(await setStudioAiPauseAction(true)).toEqual({ error: "Không lưu được trạng thái AI. Vui lòng thử lại." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
