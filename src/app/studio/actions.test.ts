import { afterEach, describe, expect, it, vi } from "vitest";
import type { VideoQc } from "@/db/schema";
import { HISTORY_GENRE } from "@/lib/story/history";
import { autoPublishEligible } from "@/../pipeline/youtube";
import { approveVideo, returnVideo, returnVideoWithNotes, saveCrewOverrideAction } from "./actions";

const mocks = vi.hoisted(() => ({
  authorized: vi.fn(async () => true),
  selectRows: vi.fn(),
  set: vi.fn(),
  returning: vi.fn(),
  dispatchPublish: vi.fn(),
}));

vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: mocks.authorized }));
vi.mock("@/db", () => ({
  db: () => {
    const selection = { from: () => selection, innerJoin: () => selection, where: mocks.selectRows };
    return {
      select: () => selection,
      update: () => ({
        set: (values: unknown) => {
          mocks.set(values);
          return { where: () => ({ returning: mocks.returning }) };
        },
      }),
    };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/story/videos", async (load) => ({
  ...await load<typeof import("@/lib/story/videos")>(),
  dispatchPublish: mocks.dispatchPublish,
}));
vi.mock("@/lib/youtube", async (load) => ({
  ...await load<typeof import("@/lib/youtube")>(),
  getYoutubeAuth: vi.fn(async () => ({ refreshToken: "test" })),
}));

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

describe("saveCrewOverrideAction", () => {
  it("role không có trong sổ nhân sự → lỗi input, không chạm DB", async () => {
    const result = await saveCrewOverrideAction({ role: "khong-ton-tai" });
    expect(result.error).toContain("Không có vai");
  });

  it("vai không tuỳ chọn (qc) gửi enabled → lỗi input (không bật/tắt được), không chạm DB", async () => {
    const result = await saveCrewOverrideAction({ role: "qc", enabled: true });
    expect(result.error).toContain("không tuỳ chọn");
  });

  it("input hợp lệ → qua được validation (lỗi tiếp theo, nếu có, là lỗi DB — không phải lỗi input)", async () => {
    const result = await saveCrewOverrideAction({ role: "video-artist", enabled: true });
    expect(result.error).not.toContain("không tuỳ chọn");
    expect(result.error).not.toContain("Không có vai");
  });
});

describe("Studio duyệt đăng và trả lại", () => {
  const shown = (reviewedThumbnailId: number | null) => ({ videoId: 1, reviewedAssetId: 21, reviewedThumbnailId });

  it("chặn duyệt và trả lại trước khi đọc video nếu chưa đăng nhập", async () => {
    mocks.authorized.mockResolvedValue(false);
    expect((await approveVideo(shown(null))).error).toContain("đăng nhập");
    expect((await returnVideo(1, "Sửa âm thanh", null)).error).toContain("đăng nhập");
    expect(mocks.selectRows).not.toHaveBeenCalled();
  });

  it("từ chối khi chủ kênh đã xem một bản xuất khác", async () => {
    mocks.selectRows.mockResolvedValue([{ assets: { "long.mp4": 22 }, meta: { title: "Mới", description: "Mới" } }]);
    expect((await approveVideo(shown(null))).error).toContain("Bản xuất đã đổi");
    expect(mocks.set).not.toHaveBeenCalled();
    expect(mocks.dispatchPublish).not.toHaveBeenCalled();
  });

  it("AC-12 [YC-3] từ chối khi bìa đã bị đổi sau lúc chủ kênh xem", async () => {
    mocks.selectRows.mockResolvedValue([{ assets: { "long.mp4": 21, "thumbnail.jpg": 200 }, meta: { title: "Mới", description: "Mới" } }]);

    expect((await approveVideo(shown(100))).error).toBe("Bìa vừa đổi, tải lại trang rồi duyệt");
    expect(mocks.set).not.toHaveBeenCalled();
    expect(mocks.dispatchPublish).not.toHaveBeenCalled();
  });

  it("AC-12 [YC-3] từ chối khi video có bìa mà lời duyệt không kèm id bìa", async () => {
    mocks.selectRows.mockResolvedValue([{ assets: { "long.mp4": 21, "thumbnail.jpg": 200 }, meta: { title: "Mới", description: "Mới" } }]);

    expect((await approveVideo(shown(null))).error).toBe("Bìa vừa đổi, tải lại trang rồi duyệt");
    expect(mocks.set).not.toHaveBeenCalled();
    expect(mocks.dispatchPublish).not.toHaveBeenCalled();
  });

  it("không dispatch video lịch sử còn đang hoàn tất dù đã có long.mp4", async () => {
    mocks.selectRows.mockResolvedValue([{
      genre: HISTORY_GENRE,
      qc: null,
      assets: { "long.mp4": 21, "thumbnail.jpg": 22 },
      meta: { title: "Đề tài", description: "Mô tả", historyFinishPending: true, historyCredits: { images: [], musicFiles: ["score.mp3"] } },
    }]);

    expect((await approveVideo(shown(22))).error).toContain("chưa hoàn tất");
    expect(mocks.set).not.toHaveBeenCalled();
    expect(mocks.dispatchPublish).not.toHaveBeenCalled();
  });

  it("giữ ghi chú của chủ kênh trên đúng bản đã xem", async () => {
    mocks.selectRows.mockResolvedValue([{ qc: null, assets: { "long.mp4": 23 } }]);
    expect((await returnVideo(1, "Sửa cảnh 2", 21)).error).toContain("Bản xuất đã đổi");
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("video giữ lại chưa có metadata vẫn có thể nhận ghi chú và về hàng đợi", async () => {
    mocks.selectRows.mockResolvedValue([{ qc: null, meta: null }]);
    mocks.returning.mockResolvedValue([{ id: 1 }]);

    expect((await returnVideo(1, " Kiểm tra lại đoạn kết ", null)).error).toBeUndefined();
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({ status: "queued", uploadStatus: "none" }));
  });

  it("giữ bản gộp cùng ghi chú trả lại, không xếp hàng dựng một chương lẻ", async () => {
    mocks.selectRows.mockResolvedValue([{
      qc: null, assets: { "long.mp4": 21 }, meta: { compilation: { videoIds: [10, 11] } },
    }]);
    mocks.returning.mockResolvedValue([{ id: 1 }]);

    expect((await returnVideo(1, "Âm thanh chương 2 bị lặp", 21)).error).toBeUndefined();
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({ status: "held", error: expect.stringContaining("Âm thanh chương 2 bị lặp") }));
  });

  it("AC-5 giữ video trinh thám kèm lý do trả về, không xếp vào hàng dựng chung", async () => {
    mocks.selectRows.mockResolvedValue([{
      qc: null, assets: { "long.mp4": 21 }, meta: null, channel: "trinh-tham", genre: "Trinh thám",
    }]);
    mocks.returning.mockResolvedValue([{ id: 1 }]);

    const result = await returnVideo(1, "Phụ đề lệch tiếng", 21);

    expect(result.error).toBeUndefined();
    expect(result.ok).toContain("giữ lại");
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({ status: "held", error: "Phụ đề lệch tiếng" }));
  });

  it("series tắt tự đăng thì không tự upload dù QC đạt", async () => {
    vi.stubEnv("GITHUB_ACTIONS", "true");
    mocks.selectRows.mockResolvedValue([{
      ytId: null, autoPublish: false, assets: { "long.mp4": 21 }, episodeChapters: 0, channel: "chuyen-doi", qc: { decision: "approval" },
    }]);
    const currentQc = { decision: "publish", machinePass: true, editorialFloor: 94, aiCoverage: 1, score: 94, sourceAssetId: 21, issues: [] } as unknown as VideoQc;

    expect(await autoPublishEligible(1, currentQc)).toBe(false);
  });

  it("AC-8 [YC-1] duyệt đăng ghi dấu chữ và ảnh đã duyệt vào meta", async () => {
    const qc = { decision: "approval", machinePass: true, editorialFloor: 94, aiCoverage: 1, score: 94, sourceAssetId: 21, issues: [] };
    mocks.selectRows.mockResolvedValue([{ qc, channel: "chuyen-doi", assets: { "long.mp4": 21 }, meta: { title: "Đã xem", description: "Mô tả" } }]);
    mocks.returning.mockResolvedValue([{ id: 1 }]);
    mocks.dispatchPublish.mockResolvedValue(true);

    expect((await approveVideo(shown(null))).error).toBeUndefined();

    const [{ meta }] = mocks.set.mock.calls[0];
    const patch = meta?.queryChunks.find((chunk: unknown) => typeof chunk === "string" && chunk.includes("ownerCopyApprovedAt")) ?? "{}";
    expect(Date.parse(JSON.parse(patch).ownerCopyApprovedAt)).not.toBeNaN();
  });

  it("đăng tự động theo QC mới thay vì kết quả của lượt dựng bị trả lại", async () => {
    vi.stubEnv("GITHUB_ACTIONS", "true");
    mocks.selectRows.mockResolvedValue([{
      ytId: null, autoPublish: true, assets: { "long.mp4": 21 }, episodeChapters: 0, channel: "chuyen-doi", qc: { decision: "approval" },
    }]);
    const currentQc = { decision: "publish", machinePass: true, editorialFloor: 94, aiCoverage: 1, score: 94, sourceAssetId: 21, issues: [] } as unknown as VideoQc;

    expect(await autoPublishEligible(1)).toBe(false);
    expect(await autoPublishEligible(1, currentQc)).toBe(true);
    mocks.selectRows.mockResolvedValue([{ ytId: null, autoPublish: true, assets: { "long.mp4": 21 }, episodeChapters: 0, channel: "chuyen-doi", meta: { elderRewriteState: "approved" } }]);
    expect(await autoPublishEligible(1, currentQc)).toBe(false);
  });
});

it("autoPublishEligible respects a hold on this asset even with a new passing QC", async () => {
  vi.stubEnv("GITHUB_ACTIONS", "true");
  const assetId = 21;
  const qc = { decision: "publish", machinePass: true, editorialFloor: 94, aiCoverage: 1, score: 94, sourceAssetId: assetId, issues: [] } as unknown as VideoQc;
  const base = { ytId: null, autoPublish: true, assets: { "long.mp4": assetId }, episodeChapters: 0, channel: "chuyen-doi", qc };
  mocks.selectRows.mockResolvedValue([{ ...base, meta: { editorApprovalAssetId: assetId } }]);
  expect(await autoPublishEligible(1, qc)).toBe(false);
  mocks.selectRows.mockResolvedValue([{ ...base, meta: { editorApprovalAssetId: 20 } }]);
  expect(await autoPublishEligible(1, qc)).toBe(true);
});

/** Lấy chuỗi JSON `qcReturn` mà `returnVideo*` ghép vào `meta` (một SQL template của drizzle). */
function readQcReturnNote(values: { meta: { queryChunks: unknown[] } }): string {
  const json = values.meta.queryChunks.find((chunk) => typeof chunk === "string" && chunk.includes("qcReturn")) as string;

  return (JSON.parse(json) as { qcReturn: { note: string } }).qcReturn.note;
}

describe("returnVideoWithNotes", () => {
  const rows = [{ qc: null, assets: { "long.mp4": 21 }, meta: null }];

  it("hai ghi chú → qcReturn.note hai dòng có mốc và hai QcIssue đúng at/until", async () => {
    mocks.selectRows.mockResolvedValue(rows);
    mocks.returning.mockResolvedValue([{ id: 1 }]);

    const notes = [{ at: 65, until: 80, note: "Âm thanh lặp" }, { at: 130, until: 150, note: " Ảnh mờ " }];
    expect((await returnVideoWithNotes(1, notes, 21)).error).toBeUndefined();

    const values = mocks.set.mock.calls[0][0];
    expect(readQcReturnNote(values)).toBe("[01:05–01:20] Âm thanh lặp\n[02:10–02:30] Ảnh mờ");
    expect(values.qc.issues).toEqual([
      { at: 65, until: 80, criterion: "pacing", severity: "major", note: "Âm thanh lặp", suggestion: "Âm thanh lặp" },
      { at: 130, until: 150, criterion: "pacing", severity: "major", note: "Ảnh mờ", suggestion: "Ảnh mờ" },
    ]);
    expect(values.status).toBe("queued");
  });

  it("tổng chuỗi ghép 2001 ký tự → lỗi, DB không đổi", async () => {
    mocks.selectRows.mockResolvedValue(rows);
    const result = await returnVideoWithNotes(1, [{ at: 0, until: 5, note: "x".repeat(2001) }], 21);

    expect(result.error).toContain("2000");
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("chỉ ghi chú trắng → lỗi cần ghi chú, DB không đổi", async () => {
    const result = await returnVideoWithNotes(1, [{ at: 0, until: 5, note: "   " }], 21);

    expect(result.error).toContain("Cần ghi chú lý do trả lại.");
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it.each([
    ["at NaN", { at: Number.NaN, until: 5, note: "a" }],
    ["at âm", { at: -1, until: 5, note: "a" }],
    ["until nhỏ hơn at", { at: 10, until: 5, note: "a" }],
    ["until vô hạn", { at: 0, until: Number.POSITIVE_INFINITY, note: "a" }],
    ["at là chuỗi", { at: "3" as unknown as number, until: 5, note: "a" }],
  ])("mốc giờ sai (%s) → lỗi, DB không đổi", async (_label, badNote) => {
    mocks.selectRows.mockResolvedValue(rows);
    const result = await returnVideoWithNotes(1, [badNote], 21);

    expect(result.error).toContain("Mốc giờ");
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("returnVideo cũ vẫn tạo đúng một issue at 0 until 0 và ghi chú nguyên văn", async () => {
    mocks.selectRows.mockResolvedValue(rows);
    mocks.returning.mockResolvedValue([{ id: 1 }]);

    expect((await returnVideo(1, " Sửa âm thanh ", 21)).error).toBeUndefined();

    const values = mocks.set.mock.calls[0][0];
    expect(values.qc.issues).toEqual([
      { at: 0, until: 0, criterion: "pacing", severity: "major", note: "Sửa âm thanh", suggestion: "Sửa âm thanh" },
    ]);
    expect(readQcReturnNote(values)).toBe("Sửa âm thanh");
  });
});
