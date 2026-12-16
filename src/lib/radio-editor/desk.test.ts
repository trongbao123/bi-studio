import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { passesPublicationReview } from "@/lib/crew/publish-evidence";
import { readEditorDesk } from "./desk";

vi.mock("@/db", () => ({ db: vi.fn() }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: async () => ({ pass: 80 }) }));
vi.mock("@/lib/crew/publish-evidence", () => ({ passesPublicationReview: vi.fn() }));
vi.mock("@/lib/story/life-elder-publication", () => ({ elderPublicationHeld: "elder" }));

/** Chuỗi truy vấn giả: mỗi lần db().select() trả về bước kế tiếp trong danh sách kết quả. */
function fakeDb(results: unknown[][]) {
  const queue = [...results];
  const chain = (rows: unknown[]) => {
    const link: Record<string, unknown> = {};
    for (const step of ["from", "innerJoin", "where"]) link[step] = () => link;
    link.limit = async () => rows;

    return link;
  };
  vi.mocked(db).mockReturnValue({ select: () => chain(queue.shift() ?? []) } as never);
}

const videoRow = (patch: Record<string, unknown> = {}) => ({
  status: "ready", uploadStatus: "none", youtubeVideoId: null, error: null, assets: { "long.mp4": 81 }, meta: {}, genre: "Chuyện đời",
  qc: null, elderHeld: false, ...patch,
});
const draft = (sourceAssetId: number) => ({ value: { sourceAssetId, ops: [{ type: "setGrade", shotId: "a", grade: "night" }] } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(passesPublicationReview).mockReturnValue(true);
});

describe("readEditorDesk", () => {
  it("AC-2 trả null khi không có video hoặc không phải Chuyện đời", async () => {
    fakeDb([[]]);
    await expect(readEditorDesk(7)).resolves.toBeNull();
    fakeDb([[videoRow({ genre: "Lịch sử" })]]);
    await expect(readEditorDesk(7)).resolves.toBeNull();
  });

  it("AC-7 đếm ops nháp chỉ khi nháp tạo trên đúng long.mp4 hiện tại", async () => {
    fakeDb([[videoRow()], [draft(81)]]);
    expect((await readEditorDesk(7))?.legacyDraftOps).toBe(1);
    fakeDb([[videoRow()], [draft(80)]]);
    expect((await readEditorDesk(7))?.legacyDraftOps).toBe(0);
    fakeDb([[videoRow()], []]);
    expect((await readEditorDesk(7))?.legacyDraftOps).toBe(0);
  });

  it("AC-7 video chưa có long.mp4 thì nháp không tính", async () => {
    fakeDb([[videoRow({ assets: {} })], [draft(81)]]);
    expect((await readEditorDesk(7))?.legacyDraftOps).toBe(0);
  });

  it("AC-7 nháp hỏng schema bị bỏ qua", async () => {
    fakeDb([[videoRow()], [{ value: { sourceAssetId: "x" } }]]);
    expect((await readEditorDesk(7))?.legacyDraftOps).toBe(0);
  });

  it("AC-6 báo cờ chờ duyệt của editor, giữ viết lại, giữ elder và QC", async () => {
    fakeDb([[videoRow({ meta: { editorApprovalAssetId: 81, slimRewriting: true }, elderHeld: true })], []]);
    vi.mocked(passesPublicationReview).mockReturnValue(false);
    const desk = await readEditorDesk(7);
    expect(desk).toMatchObject({ approvalPending: true, slimRewriting: true, elderHeld: true, qcPassed: false });
    expect(passesPublicationReview).toHaveBeenCalledWith({ qc: null, assetId: 81, passScore: 80 });
  });

  it("AC-6 video sạch: không cờ nào bật, QC đạt", async () => {
    fakeDb([[videoRow()], []]);
    expect(await readEditorDesk(7)).toMatchObject({ approvalPending: false, slimRewriting: false, elderHeld: false, qcPassed: true, status: "ready" });
  });
});
