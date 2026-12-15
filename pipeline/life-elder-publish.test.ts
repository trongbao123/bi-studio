import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { publishToYoutube } from "./youtube";
import { replaceOnYoutube } from "./replace-youtube";

/** Rejected boundaries must not reserve, record work or access remote resources. */
const dependencies = vi.hoisted(() => ({ source: vi.fn(), update: vi.fn(), tracker: vi.fn(), startJob: vi.fn(), loadSecrets: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: dependencies.source }) }), update: dependencies.update }) }));
vi.mock("./progress", () => ({ Tracker: dependencies.tracker }));
vi.mock("./crew", () => ({ CrewRecorder: class { start = dependencies.startJob; }, runUrl: vi.fn() }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: dependencies.loadSecrets }));

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("AC-5 central publication hold boundary", () => {
  it("a direct uploader cannot bypass a held source even with an uploading flag", async () => {
    dependencies.source.mockResolvedValue([{ id: 9, uploadStatus: "uploading", meta: { slimRewriting: true } }]);
    await expect(publishToYoutube(9, { long: "/unused", longAssetId: 301 })).rejects.toThrow("giữ");
    expect(dependencies.tracker).not.toHaveBeenCalled();
    expect(dependencies.startJob).not.toHaveBeenCalled();
    expect(dependencies.update).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("upload requires a committed reservation before work starts", async () => {
    dependencies.source.mockResolvedValue([{ id: 9, uploadStatus: "none", meta: null }]);
    await expect(publishToYoutube(9, { long: "/unused", longAssetId: 301 })).rejects.toThrow("giữ chỗ");
    expect(dependencies.tracker).not.toHaveBeenCalled();
    expect(dependencies.update).not.toHaveBeenCalled();
  });

  it("replace rejects a held public video before secret loading, deletion or database changes", async () => {
    dependencies.source.mockResolvedValue([{ id: 9, status: "published", youtubeVideoId: "keep-public", meta: { slimRewriting: true } }]);
    await expect(replaceOnYoutube(9)).rejects.toThrow("không thay hoặc xoá");
    expect(dependencies.loadSecrets).not.toHaveBeenCalled();
    expect(dependencies.update).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
