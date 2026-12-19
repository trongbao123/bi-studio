import { afterEach, describe, expect, it, vi } from "vitest";
import { saveAiRoutingAction } from "./actions";

const mocks = vi.hoisted(() => ({ authorized: vi.fn(async () => true), values: vi.fn(), revalidate: vi.fn() }));

vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: mocks.authorized }));
vi.mock("next/cache", async (original) => ({ ...(await original<typeof import("next/cache")>()), revalidatePath: mocks.revalidate }));
vi.mock("@/db", () => ({
  db: () => ({
    insert: () => ({
      values: (value: unknown) => {
        mocks.values(value);
        return { onConflictDoUpdate: async () => undefined };
      },
    }),
  }),
}));

afterEach(() => vi.resetAllMocks());

describe("saveAiRoutingAction (chuỗi AI vẽ ảnh)", () => {
  it("chưa đăng nhập → lỗi, không ghi DB", async () => {
    mocks.authorized.mockResolvedValue(false);
    const result = await saveAiRoutingAction([{ provider: "codex", model: "gpt-image (gói)" }]);
    expect(result.error).toContain("đăng nhập");
    expect(mocks.values).not.toHaveBeenCalled();
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it("đã đăng nhập → ghi chuỗi vẽ ảnh vào image_routing", async () => {
    mocks.authorized.mockResolvedValue(true);
    const result = await saveAiRoutingAction([{ provider: "codex", model: "gpt-image (gói)" }]);
    expect(result.error).toBeUndefined();
    expect(mocks.values).toHaveBeenCalledWith(expect.objectContaining({ key: "image_routing" }));
  });

  it("lưu được chuỗi vẽ trên trình duyệt [web] (AC-8)", async () => {
    mocks.authorized.mockResolvedValue(true);
    await saveAiRoutingAction([{ provider: "web", model: "" }]);
    expect(mocks.values).toHaveBeenCalledWith(expect.objectContaining({ key: "image_routing", value: [{ provider: "web", model: "" }] }));
  });
});
