import { beforeEach, expect, it, vi } from "vitest";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { enqueueRadioExport } from "@/lib/radio-editor/export";
import { queueRadioExport } from "./export-action";

vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: vi.fn() }));
vi.mock("@/lib/radio-editor/export", () => ({ enqueueRadioExport: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
beforeEach(() => vi.resetAllMocks());

it("AC-6 chặn job trước khi kiểm dữ liệu nếu thiếu quyền, chặn revision không hợp lệ và giấu lỗi dispatch", async () => {
  const valid = { videoId: 1, revision: 3 };
  vi.mocked(isStudioAuthorized).mockResolvedValue(false);
  await expect(queueRadioExport(valid)).rejects.toThrow("đăng nhập");
  vi.mocked(isStudioAuthorized).mockResolvedValue(true);
  await expect(queueRadioExport({ ...valid, revision: -1 })).rejects.toThrow();
  expect(enqueueRadioExport).not.toHaveBeenCalled();
  vi.mocked(enqueueRadioExport).mockRejectedValue(new Error("credential=private"));
  await expect(queueRadioExport(valid)).rejects.toThrow(/^Không thể xếp hàng xuất video\.$/);
});
