import { beforeEach, describe, expect, it, vi } from "vitest";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { readEditorDesk } from "@/lib/radio-editor/desk";
import { EditorPublishBlock, EditorPublishKind } from "@/lib/radio-editor/desk-policy";
import { RadioJobStatus } from "@/lib/radio-editor/enums/RadioJobStatus.enum";
import { readRadioExportStatus } from "@/lib/radio-editor/export";
import { loadRadioEditor } from "@/lib/radio-editor/read";
import { readRadioHistory } from "@/lib/radio-editor/storage";
import { loadVideoDetail } from "../load-video-detail";
import { WorkbenchLoadKind } from "./enums/WorkbenchLoadKind.enum";
import { loadWorkbench } from "./load-workbench";

vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: vi.fn() }));
vi.mock("@/lib/radio-editor/read", () => ({ loadRadioEditor: vi.fn() }));
vi.mock("@/lib/radio-editor/storage", () => ({ readRadioHistory: vi.fn() }));
vi.mock("@/lib/radio-editor/export", () => ({ readRadioExportStatus: vi.fn() }));
vi.mock("@/lib/radio-editor/desk", () => ({ readEditorDesk: vi.fn() }));
vi.mock("../load-video-detail", () => ({ loadVideoDetail: vi.fn() }));

const lifeDetail = {
  panel: { life: true, longAssetId: 81, card: { id: 12, durationSec: 5400 } }, storyboard: null, progress: { steps: {} }, music: [], isRadio: false, webImages: [],
};
const otherDetail = { ...lifeDetail, panel: { life: false, longAssetId: 81, card: { id: 12, durationSec: 60 } }, music: ["Bản B"] };
const model = {
  videoId: 12, title: "Mẹ tôi", lifeScenes: true, editable: true, readOnlyReason: null, currentAssetId: 81, sourceAssetId: 81,
  hasExportChanges: false, duration: 20, music: ["Bản A"], cues: [],
  segments: [
    { index: 0, start: 0, end: 10, scene: "house", posterUrl: null, firstLine: "a", needsTts: false, originalShot: { shotId: "a" } },
    { index: 1, start: 10, end: 20, scene: "house", posterUrl: null, firstLine: "b", needsTts: false, originalShot: { shotId: "b" } },
  ],
};
const desk = {
  status: "awaiting_approval", uploadStatus: "none", youtubeVideoId: null, error: null, assets: { "long.mp4": 81 }, approvalPending: true, legacyDraftOps: 0,
  qcPassed: true, slimRewriting: false, elderHeld: false,
};

/** Mở xưởng của video 12 với query cho trước. */
function open(search: Record<string, string | string[] | undefined> = {}) {
  return loadWorkbench({ videoId: 12, search });
}

beforeEach(() => {
  vi.mocked(isStudioAuthorized).mockResolvedValue(true);
  vi.mocked(loadVideoDetail).mockResolvedValue(lifeDetail as never);
  vi.mocked(loadRadioEditor).mockResolvedValue(model as never);
  vi.mocked(readEditorDesk).mockResolvedValue(desk as never);
  vi.mocked(readRadioHistory).mockResolvedValue({ revision: 4, entries: [] } as never);
  vi.mocked(readRadioExportStatus).mockResolvedValue(null);
});

describe("loadWorkbench", () => {
  it("AC-1 chưa đăng nhập hoặc không có video -> Missing, không đọc dữ liệu editor", async () => {
    vi.mocked(isStudioAuthorized).mockResolvedValue(false);
    expect((await open()).kind).toBe(WorkbenchLoadKind.Missing);
    vi.mocked(isStudioAuthorized).mockResolvedValue(true);
    vi.mocked(loadVideoDetail).mockResolvedValue(null);
    expect((await open()).kind).toBe(WorkbenchLoadKind.Missing);
    expect(readEditorDesk).not.toHaveBeenCalled();
  });

  it("AC-4 kênh khác -> Ready không editor, đoạn từ storyboard, nhạc từ meta, không đọc dữ liệu Chuyện đời", async () => {
    vi.mocked(loadVideoDetail).mockResolvedValue(otherDetail as never);
    const result = await open();

    expect(result.kind).toBe(WorkbenchLoadKind.Ready);
    if (result.kind !== WorkbenchLoadKind.Ready) return;
    expect(result.editor).toBeNull();
    expect(result.tracks.music).toEqual(["Bản B"]);
    expect(readRadioHistory).not.toHaveBeenCalled();
    expect(loadRadioEditor).not.toHaveBeenCalled();
  });

  it("AC-5 Chuyện đời -> Ready kèm editor, đoạn lấy từ model, nút duyệt đúng bản đang xem", async () => {
    const result = await open();

    expect(result.kind).toBe(WorkbenchLoadKind.Ready);
    if (result.kind !== WorkbenchLoadKind.Ready) return;
    expect(result.tracks.segments).toHaveLength(2);
    expect(result.editor?.desk.decision).toEqual({ kind: EditorPublishKind.Approve, block: null });
    expect(result.editor?.desk.downloadUrl).toBe("/api/videos/12/long.mp4?v=81");
    expect(result.editor?.desk.assetId).toBe(81);
    expect(result.editor?.editRestriction).toBeNull();
  });

  it("AC-7 nháp màn cũ -> banner và quyết định khoá LegacyDraft", async () => {
    vi.mocked(readEditorDesk).mockResolvedValue({ ...desk, legacyDraftOps: 2 } as never);
    const result = await open();

    if (result.kind !== WorkbenchLoadKind.Ready) throw new Error("cần Ready");
    expect(result.editor?.desk.legacyDraft).toEqual({ ops: 2, href: "/studio/edit/12?legacy=1" });
    expect(result.editor?.desk.decision).toEqual({ kind: null, block: EditorPublishBlock.LegacyDraft });
  });

  it("BR-W4 lượt xuất đang chạy -> khoá duyệt vì Exporting", async () => {
    vi.mocked(readRadioExportStatus).mockResolvedValue({ status: RadioJobStatus.Running, revision: 4, updatedAt: "", summary: null } as never);
    const result = await open();

    if (result.kind !== WorkbenchLoadKind.Ready) throw new Error("cần Ready");
    expect(result.editor?.desk.decision.block).toBe(EditorPublishBlock.Exporting);
    expect(result.editor?.job?.status).toBe(RadioJobStatus.Running);
  });

  it("edge 10 video không sửa được -> editRestriction mang lý do của model", async () => {
    vi.mocked(loadRadioEditor).mockResolvedValue({ ...model, editable: false, readOnlyReason: "Thiếu EDL" } as never);
    const result = await open();

    if (result.kind !== WorkbenchLoadKind.Ready) throw new Error("cần Ready");
    expect(result.editor?.editRestriction).toBe("Thiếu EDL");
  });

  it("AC-3 ?v= hoặc ?asset= lệch bản hiện tại -> Stale", async () => {
    for (const search of [{ v: "80" }, { asset: "80" }]) {
      expect((await open(search)).kind).toBe(WorkbenchLoadKind.Stale);
    }
    expect((await open({ asset: "81" })).kind).toBe(WorkbenchLoadKind.Ready);
  });

  it("AC-3 ?shot= hợp lệ + asset khớp, chưa có seg -> Redirect sang ?seg=", async () => {
    expect(await open({ asset: "81", shot: "b" })).toEqual({ kind: WorkbenchLoadKind.Redirect, href: "/videos/12?seg=1" });
  });

  it("AC-3 shot lạ, thiếu asset hoặc đã có seg -> mở bình thường, không vòng lặp", async () => {
    for (const search of [{ asset: "81", shot: "zzz" }, { shot: "b" }, { asset: "81", shot: "b", seg: "0" }]) {
      expect((await open(search)).kind).toBe(WorkbenchLoadKind.Ready);
    }
  });

  it("AC-34 Chuyện đời chưa có đoạn nào -> Ready với editor và 0 đoạn, không 404", async () => {
    vi.mocked(loadRadioEditor).mockResolvedValue({ ...model, segments: [], editable: false, readOnlyReason: "Thiếu EDL" } as never);
    const result = await open();

    if (result.kind !== WorkbenchLoadKind.Ready) throw new Error("cần Ready");
    expect(result.tracks.segments).toEqual([]);
    expect(result.editor?.model.segments).toEqual([]);
  });

  it("Chuyện đời không có mô hình biên tập (định dạng khác) -> Ready không editor", async () => {
    vi.mocked(loadRadioEditor).mockResolvedValue(null);
    const result = await open();

    if (result.kind !== WorkbenchLoadKind.Ready) throw new Error("cần Ready");
    expect(result.editor).toBeNull();
  });

  it("Chuyện đời mà kho trạng thái duyệt không có -> Missing", async () => {
    vi.mocked(readEditorDesk).mockResolvedValue(null);
    expect((await open()).kind).toBe(WorkbenchLoadKind.Missing);
  });

  it("AC-7 [YC-1] đang dựng lại mà mở link bản cũ thì vẫn vào trang, không báo Stale", async () => {
    const rendering = { ...lifeDetail, isRadio: true, webImages: [], panel: { ...lifeDetail.panel, card: { ...lifeDetail.panel.card, status: "rendering" } } };
    vi.mocked(loadVideoDetail).mockResolvedValue(rendering as never);

    expect((await open({ asset: "999" })).kind).toBe(WorkbenchLoadKind.Ready);
  });

  it("AC-7 [YC-1] dựng lỗi không còn bản cũ mà mở link cũ thì vẫn vào trang", async () => {
    const card = { ...lifeDetail.panel.card, status: "failed" };
    const failed = { ...lifeDetail, isRadio: true, webImages: [], panel: { ...lifeDetail.panel, longAssetId: null, card } };
    vi.mocked(loadVideoDetail).mockResolvedValue(failed as never);
    vi.mocked(loadRadioEditor).mockResolvedValue({ ...model, currentAssetId: null } as never);

    expect((await open({ asset: "999" })).kind).toBe(WorkbenchLoadKind.Ready);
  });
});
