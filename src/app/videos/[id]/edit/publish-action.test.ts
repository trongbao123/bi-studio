import { beforeEach, expect, it, vi } from "vitest";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { approveVideo } from "@/app/studio/actions";
import { publishReviewedVideoAction } from "@/app/actions";
import { readEditorDesk } from "@/lib/radio-editor/desk";
import { EditorPublishKind } from "@/lib/radio-editor/desk-policy";
import { reviewRadioExport } from "./publish-action";

vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: vi.fn() }));
vi.mock("@/app/studio/actions", () => ({ approveVideo: vi.fn() }));
vi.mock("@/app/actions", () => ({ publishReviewedVideoAction: vi.fn() }));
vi.mock("@/lib/radio-editor/desk", () => ({ readEditorDesk: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const desk = { legacyDraftOps: 0 };
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(isStudioAuthorized).mockResolvedValue(true);
  vi.mocked(readEditorDesk).mockResolvedValue(desk as never);
  vi.mocked(approveVideo).mockResolvedValue({ ok: "Đã duyệt" });
  vi.mocked(publishReviewedVideoAction).mockResolvedValue({ ok: "Đang đăng" });
});

it("AC-6 chặn khi chưa đăng nhập trước mọi truy vấn", async () => {
  vi.mocked(isStudioAuthorized).mockResolvedValue(false);
  await expect(reviewRadioExport({ videoId: 1, assetId: 5, kind: EditorPublishKind.Approve })).resolves.toEqual({ error: "Cần đăng nhập Studio." });
  expect(readEditorDesk).not.toHaveBeenCalled();
  expect(approveVideo).not.toHaveBeenCalled();
});

it("AC-6 duyệt bản đang chờ (awaiting_approval/held) đúng asset đang xem", async () => {
  await expect(reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Approve })).resolves.toEqual({ ok: "Đã duyệt" });
  expect(approveVideo).toHaveBeenCalledWith(9, 5);
  expect(publishReviewedVideoAction).not.toHaveBeenCalled();
});

it("AC-6 đăng bản ready đúng asset đang xem", async () => {
  await expect(reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Publish })).resolves.toEqual({ ok: "Đang đăng" });
  expect(publishReviewedVideoAction).toHaveBeenCalledWith({ videoId: 9, reviewedAssetId: 5 });
  expect(approveVideo).not.toHaveBeenCalled();
});

it("AC-6 trả nguyên lỗi của action nền để hiển thị", async () => {
  vi.mocked(approveVideo).mockResolvedValue({ error: "Không duyệt được" });
  await expect(reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Approve })).resolves.toEqual({ error: "Không duyệt được" });
});

it("AC-7 còn nháp màn cũ thì không duyệt, không đăng", async () => {
  vi.mocked(readEditorDesk).mockResolvedValue({ legacyDraftOps: 3 } as never);
  for (const kind of Object.values(EditorPublishKind)) {
    const result = await reviewRadioExport({ videoId: 9, assetId: 5, kind });
    expect(result.error).toContain("màn cũ");
  }
  expect(approveVideo).not.toHaveBeenCalled();
  expect(publishReviewedVideoAction).not.toHaveBeenCalled();
});

it("AC-2 id, asset hoặc kind rác bị chặn ở biên", async () => {
  await expect(reviewRadioExport({ videoId: -1, assetId: 5, kind: EditorPublishKind.Publish })).rejects.toThrow();
  await expect(reviewRadioExport({ videoId: 1, assetId: Number.NaN, kind: EditorPublishKind.Publish })).rejects.toThrow();
  await expect(reviewRadioExport({ videoId: 1, assetId: 5, kind: "other" as never })).rejects.toThrow();
  expect(approveVideo).not.toHaveBeenCalled();
});

it("AC-2 video không còn tồn tại hoặc không phải Chuyện đời", async () => {
  vi.mocked(readEditorDesk).mockResolvedValue(null);
  await expect(reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Publish })).resolves.toEqual({ error: "Không tìm thấy video." });
});
