import { beforeEach, expect, it, vi } from "vitest";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { approveVideo } from "@/app/studio/actions";
import { publishReviewedVideoAction } from "@/app/actions";
import { readEditorDesk } from "@/lib/radio-editor/desk";
import { EditorPublishKind } from "@/lib/radio-editor/desk-policy";
import { EDITOR_BLOCK_MESSAGE, EDITOR_DESK_MESSAGE } from "@/lib/radio-editor/constants/export.constant";
import { EditorPublishBlock } from "@/lib/radio-editor/enums/EditorPublishBlock.enum";
import { readRadioExportStatus } from "@/lib/radio-editor/export";
import { loadRadioEditor } from "@/lib/radio-editor/read";
import { readRadioHistory } from "@/lib/radio-editor/storage";
import { reviewRadioExport } from "./publish-action";

vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: vi.fn() }));
vi.mock("@/app/studio/actions", () => ({ approveVideo: vi.fn() }));
vi.mock("@/app/actions", () => ({ publishReviewedVideoAction: vi.fn() }));
vi.mock("@/lib/radio-editor/desk", () => ({ readEditorDesk: vi.fn() }));
vi.mock("@/lib/radio-editor/export", () => ({ readRadioExportStatus: vi.fn() }));
vi.mock("@/lib/radio-editor/read", () => ({ loadRadioEditor: vi.fn() }));
vi.mock("@/lib/radio-editor/storage", () => ({ readRadioHistory: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const STALE_MESSAGE = `${EDITOR_DESK_MESSAGE.staleExportTitle}. ${EDITOR_DESK_MESSAGE.staleExportHint}`;
const readyDesk = {
  status: "ready", uploadStatus: "none", youtubeVideoId: null, error: null, assets: { "long.mp4": 5 },
  approvalPending: false, legacyDraftOps: 0, qcPassed: true, slimRewriting: false, elderHeld: false,
};
const heldDesk = { ...readyDesk, status: "held", approvalPending: true };
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(isStudioAuthorized).mockResolvedValue(true);
  vi.mocked(readEditorDesk).mockResolvedValue(heldDesk as never);
  vi.mocked(readRadioHistory).mockResolvedValue({ revision: 2, entries: [] });
  vi.mocked(readRadioExportStatus).mockResolvedValue(null);
  vi.mocked(loadRadioEditor).mockResolvedValue({ currentAssetId: 5, hasExportChanges: false } as never);
  vi.mocked(approveVideo).mockResolvedValue({ ok: "Đã duyệt" });
  vi.mocked(publishReviewedVideoAction).mockResolvedValue({ ok: "Đang đăng" });
});

it("AC-6 chặn khi chưa đăng nhập trước mọi truy vấn", async () => {
  vi.mocked(isStudioAuthorized).mockResolvedValue(false);
  await expect(reviewRadioExport({ videoId: 1, assetId: 5, kind: EditorPublishKind.Approve })).resolves.toEqual({ error: "Cần đăng nhập Studio." });
  expect(readEditorDesk).not.toHaveBeenCalled();
  expect(readRadioHistory).not.toHaveBeenCalled();
  expect(approveVideo).not.toHaveBeenCalled();
});

it("AC-6 duyệt bản đang chờ (awaiting_approval/held) đúng asset đang xem", async () => {
  await expect(reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Approve })).resolves.toEqual({ ok: "Đã duyệt" });
  expect(approveVideo).toHaveBeenCalledWith({ videoId: 9, reviewedAssetId: 5, reviewedThumbnailId: null });
  expect(publishReviewedVideoAction).not.toHaveBeenCalled();
});

it("AC-6 đăng bản ready đúng asset đang xem", async () => {
  vi.mocked(readEditorDesk).mockResolvedValue(readyDesk as never);
  await expect(reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Publish })).resolves.toEqual({ ok: "Đang đăng" });
  expect(publishReviewedVideoAction).toHaveBeenCalledWith({ videoId: 9, reviewedAssetId: 5 });
  expect(approveVideo).not.toHaveBeenCalled();
});

it("AC-6 trả nguyên lỗi của action nền để hiển thị", async () => {
  vi.mocked(approveVideo).mockResolvedValue({ error: "Không duyệt được" });
  await expect(reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Approve })).resolves.toEqual({ error: "Không duyệt được" });
});

it("AC-7 còn nháp màn cũ thì không duyệt, không đăng", async () => {
  vi.mocked(readEditorDesk).mockResolvedValue({ ...heldDesk, legacyDraftOps: 3 } as never);
  const approve = await reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Approve });
  expect(approve).toEqual({ error: EDITOR_BLOCK_MESSAGE[EditorPublishBlock.LegacyDraft] });
  vi.mocked(readEditorDesk).mockResolvedValue({ ...readyDesk, legacyDraftOps: 3 } as never);
  const publish = await reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Publish });
  expect(publish).toEqual({ error: EDITOR_BLOCK_MESSAGE[EditorPublishBlock.LegacyDraft] });
  expect(approveVideo).not.toHaveBeenCalled();
  expect(publishReviewedVideoAction).not.toHaveBeenCalled();
});

it("AC-6 server từ chối khi job xuất đang chạy (tab khác vừa bấm Xuất)", async () => {
  vi.mocked(readRadioExportStatus).mockResolvedValue({ status: "running", revision: 3, updatedAt: "", summary: null } as never);
  const result = await reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Approve });
  expect(result).toEqual({ error: EDITOR_BLOCK_MESSAGE[EditorPublishBlock.Exporting] });
  expect(approveVideo).not.toHaveBeenCalled();
});

it("AC-6 server từ chối khi còn chỉnh sửa chưa xuất", async () => {
  vi.mocked(loadRadioEditor).mockResolvedValue({ currentAssetId: 5, hasExportChanges: true } as never);
  const result = await reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Approve });
  expect(result).toEqual({ error: EDITOR_BLOCK_MESSAGE[EditorPublishBlock.Unexported] });
  expect(approveVideo).not.toHaveBeenCalled();
});

it("AC-6 server từ chối bản ready còn cờ chờ duyệt, QC chưa đạt, giữ viết lại", async () => {
  const cases = [
    [{ approvalPending: true }, EditorPublishBlock.ApprovalPending],
    [{ qcPassed: false }, EditorPublishBlock.QcNotPassed],
    [{ slimRewriting: true }, EditorPublishBlock.SlimRewriting],
    [{ elderHeld: true }, EditorPublishBlock.ElderHold],
  ] as const;
  for (const [patch, block] of cases) {
    vi.mocked(readEditorDesk).mockResolvedValue({ ...readyDesk, ...patch } as never);
    const result = await reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Publish });
    expect(result).toEqual({ error: EDITOR_BLOCK_MESSAGE[block] });
  }
  expect(publishReviewedVideoAction).not.toHaveBeenCalled();
});

it("AC-6 server từ chối khi asset hoặc loại thao tác khác điều đang đúng (bản đã đổi)", async () => {
  const stale = await reviewRadioExport({ videoId: 9, assetId: 4, kind: EditorPublishKind.Approve });
  expect(stale).toEqual({ error: STALE_MESSAGE });
  const wrongKind = await reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Publish });
  expect(wrongKind).toEqual({ error: STALE_MESSAGE });
  expect(approveVideo).not.toHaveBeenCalled();
  expect(publishReviewedVideoAction).not.toHaveBeenCalled();
});

const coverDesk = { ...heldDesk, assets: { "long.mp4": 5, "thumbnail.jpg": 200 } };

it("AC-12 [YC-3] bìa đã đổi sau lúc chủ kênh xem trang chi tiết thì không duyệt", async () => {
  vi.mocked(readEditorDesk).mockResolvedValue(coverDesk as never);

  const outcome = await reviewRadioExport({ videoId: 9, assetId: 5, thumbnailAssetId: 100, kind: EditorPublishKind.Approve });

  expect(outcome).toEqual({ error: "Bìa vừa đổi, tải lại trang rồi duyệt" });
  expect(approveVideo).not.toHaveBeenCalled();
  expect(publishReviewedVideoAction).not.toHaveBeenCalled();
});

it("AC-12 [YC-3] bìa đang xem còn đúng thì duyệt và gửi kèm id bìa", async () => {
  vi.mocked(readEditorDesk).mockResolvedValue(coverDesk as never);

  await reviewRadioExport({ videoId: 9, assetId: 5, thumbnailAssetId: 200, kind: EditorPublishKind.Approve });

  expect(approveVideo).toHaveBeenCalledWith({ videoId: 9, reviewedAssetId: 5, reviewedThumbnailId: 200 });
});

it("AC-12 [YC-3] bấm đăng mà bìa đang xem đã cũ hoặc thiếu id bìa thì không đăng", async () => {
  vi.mocked(readEditorDesk).mockResolvedValue({ ...readyDesk, assets: { "long.mp4": 5, "thumbnail.jpg": 200 } } as never);

  const changed = await reviewRadioExport({ videoId: 9, assetId: 5, thumbnailAssetId: 100, kind: EditorPublishKind.Publish });
  const missing = await reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Publish });

  expect(changed).toEqual({ error: "Bìa vừa đổi, tải lại trang rồi duyệt" });
  expect(missing).toEqual({ error: "Bìa vừa đổi, tải lại trang rồi duyệt" });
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
  vi.mocked(readEditorDesk).mockResolvedValue(heldDesk as never);
  vi.mocked(loadRadioEditor).mockResolvedValue(null);
  await expect(reviewRadioExport({ videoId: 9, assetId: 5, kind: EditorPublishKind.Publish })).resolves.toEqual({ error: "Không tìm thấy video." });
});
