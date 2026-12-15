import { beforeEach, expect, it, vi } from "vitest";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { pollRadioSuggestion, saveRadioEdit, requestRadioSuggestion, undoRadioEdit } from "./actions";

vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: vi.fn() }));
vi.mock("@/lib/radio-editor/storage", () => ({
  persistRadioEdit: vi.fn(), revertRadioEdit: vi.fn(), enqueueRadioSuggestion: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const selection = { videoId: 8, revision: 0, sourceAssetId: 12, segmentIndex: 1, cueIndex: 4 };

beforeEach(() => vi.resetAllMocks());

it("AC-4 chặn mọi thay đổi và gọi AI trước khi truy vấn dữ liệu", async () => {
  vi.mocked(isStudioAuthorized).mockResolvedValue(false);
  await expect(saveRadioEdit({ ...selection, change: { kind: "redraw" } })).rejects.toThrow("đăng nhập");
  await expect(undoRadioEdit(selection)).rejects.toThrow("đăng nhập");
  await expect(requestRadioSuggestion(selection)).rejects.toThrow("đăng nhập");
  await expect(pollRadioSuggestion({ videoId: 8, jobId: 9 })).rejects.toThrow("đăng nhập");
});

it("AC-4 kiểm tra ID, câu trống và loại thao tác ở biên action", async () => {
  vi.mocked(isStudioAuthorized).mockResolvedValue(true);
  await expect(saveRadioEdit({ ...selection, change: { kind: "speech", cueIndex: 4, text: " " } })).rejects.toThrow();
  await expect(undoRadioEdit({ ...selection, videoId: -1 })).rejects.toThrow();
  await expect(requestRadioSuggestion({ ...selection, cueIndex: -1 })).rejects.toThrow();
});

it("AC-4 ẩn thông tin nhạy cảm trong lỗi từ nhà cung cấp AI", async () => {
  vi.mocked(isStudioAuthorized).mockResolvedValue(true);
  const { enqueueRadioSuggestion } = await import("@/lib/radio-editor/storage");
  vi.mocked(enqueueRadioSuggestion).mockRejectedValue(new Error("network?api_key=secret"));
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await expect(requestRadioSuggestion(selection)).resolves.toEqual({ ok: false, message: "Chưa thể lấy gợi ý từ AI." });
    expect(logged).toHaveBeenCalled();
    expect(JSON.stringify(logged.mock.calls)).not.toContain("secret");
  } finally { logged.mockRestore(); }
});

it("AC-5 bỏ tác giả và metadata tự khai, chuẩn hóa câu trước khi lưu", async () => {
  vi.mocked(isStudioAuthorized).mockResolvedValue(true);
  const { persistRadioEdit } = await import("@/lib/radio-editor/storage");
  const change = { kind: "caption", cueIndex: 4, text: "  Lời mới  " };
  await saveRadioEdit({ ...selection, actor: "người khác", change });
  expect(persistRadioEdit).toHaveBeenCalledWith({
    videoId: 8, sourceAssetId: 12, revision: 0, segmentIndex: 1, change: { ...change, text: "Lời mới" },
  });
});

it("returns draft conflicts across the server action boundary", async () => {
  vi.mocked(isStudioAuthorized).mockResolvedValue(true);
  const { RadioEditConflict } = await import("@/lib/radio-editor/storage-error");
  const { revertRadioEdit } = await import("@/lib/radio-editor/storage");
  vi.mocked(revertRadioEdit).mockRejectedValue(new RadioEditConflict("Bản nháp đã thay đổi."));
  await expect(undoRadioEdit(selection)).resolves.toEqual({ ok: false, message: "Bản nháp đã thay đổi." });
});
