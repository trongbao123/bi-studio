import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { publishToYoutube } from "./youtube";
import { replaceOnYoutube } from "./replace-youtube";

/** Rejected boundaries must not reserve, record work or access remote resources. */
const dependencies = vi.hoisted(() => ({ source: vi.fn(), reason: vi.fn(), update: vi.fn(), tracker: vi.fn(), startJob: vi.fn(), loadSecrets: vi.fn(), chapterHold: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: dependencies.source }) }), update: () => ({ set: (patch: unknown) => { dependencies.update(patch); return { where: dependencies.reason }; } }) }) }));
vi.mock("./progress", () => ({ Tracker: dependencies.tracker }));
vi.mock("./crew", () => ({ CrewRecorder: class { start = dependencies.startJob; }, runUrl: vi.fn() }));
vi.mock("@/lib/story/life-elder-hold", () => ({ hasLifeElderVideoPublicationHold: async () => false, hasLifeElderRewriteHold: dependencies.chapterHold }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: dependencies.loadSecrets }));

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
  dependencies.chapterHold.mockResolvedValue(false);
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("AC-5 central publication hold boundary", () => {
  it("a direct uploader cannot bypass a held source even with an uploading flag", async () => {
    dependencies.source.mockResolvedValue([{ id: 9, uploadStatus: "uploading", meta: { slimRewriting: true } }]);
    await expect(publishToYoutube(9, { long: "/unused", longAssetId: 301 })).resolves.toBeUndefined();
    expect(dependencies.tracker).not.toHaveBeenCalled();
    expect(dependencies.startJob).not.toHaveBeenCalled();
    expect(dependencies.update).toHaveBeenCalledWith(expect.objectContaining({ uploadError: expect.any(String) }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("a reserved approved replacement still requires explicit owner publication", async () => {
    dependencies.source.mockResolvedValue([{ id: 9, chapterId: 7, assets: { "long.mp4": 301 }, uploadStatus: "uploading", meta: { elderRewriteState: "approved" } }]);
    await expect(publishToYoutube(9, { long: "/unused", longAssetId: 301 })).resolves.toBeUndefined();
    expect(dependencies.update).toHaveBeenCalledWith(expect.objectContaining({ uploadError: expect.stringContaining("chủ kênh") }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("upload requires a committed reservation before work starts", async () => {
    dependencies.source.mockResolvedValue([{ id: 9, uploadStatus: "none", meta: null }]);
    await expect(publishToYoutube(9, { long: "/unused", longAssetId: 301 })).resolves.toBeUndefined();
    expect(dependencies.tracker).not.toHaveBeenCalled();
    expect(dependencies.update).not.toHaveBeenCalled();
  });

  it("a newly created sibling cannot bypass its chapter's persisted hold", async () => {
    dependencies.source.mockResolvedValue([{ id: 10, chapterId: 7, uploadStatus: "uploading", meta: null }]);
    dependencies.chapterHold.mockResolvedValue(true);
    await expect(publishToYoutube(10, { long: "/unused", longAssetId: 501 })).resolves.toBeUndefined();
    expect(dependencies.tracker).not.toHaveBeenCalled();
    expect(dependencies.update).toHaveBeenCalledWith(expect.objectContaining({ uploadError: expect.any(String) }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("replace rejects a held public video before secret loading, deletion or database changes", async () => {
    dependencies.source.mockResolvedValue([{ id: 9, status: "published", youtubeVideoId: "keep-public", meta: { slimRewriting: true } }]);
    await expect(replaceOnYoutube(9)).rejects.toThrow("không thay hoặc xoá");
    expect(dependencies.loadSecrets).not.toHaveBeenCalled();
    expect(dependencies.update).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("replace also preserves a public sibling while the original chapter is held", async () => {
    dependencies.source.mockResolvedValue([{ id: 10, chapterId: 7, status: "published", youtubeVideoId: "keep-sibling-public", meta: null }]);
    dependencies.chapterHold.mockResolvedValue(true);
    await expect(replaceOnYoutube(10)).rejects.toThrow("không thay hoặc xoá");
    expect(dependencies.loadSecrets).not.toHaveBeenCalled();
    expect(dependencies.update).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

});
