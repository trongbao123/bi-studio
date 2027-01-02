import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { publishFromRelease } from "./publish";
import { replaceOnYoutube } from "./replace-youtube";

const mocks = vi.hoisted(() => ({
  assets: {} as Record<string, number>,
  releaseByName: {} as Record<string, number>,
  sentThumbnail: [] as string[],
  status: "ready",
  missingAssetId: 0,
}));
const video = () => ({
  id: 10116, chapterId: 5, status: mocks.status, uploadStatus: "uploading", youtubeVideoId: "old-1", youtubeShortId: null,
  publishAt: new Date("2999-01-01T00:00:00Z"), qc: null, meta: null, assets: mocks.assets, uploadError: null, genre: "Trinh thám", yt: "new-1", at: null,
});

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ where: async () => [{ ...video(), seriesId: 3, title: "t", channel: "trinh-tham" }] }) }),
    update: () => ({ set: () => ({ where: () => Object.assign(Promise.resolve([]), { catch: async () => [] }) }) }),
  }),
}));
vi.mock("node:child_process", () => ({
  execFile: (_command: string, args: string[], done: (error: Error | null) => void) => {
    const directory = args[args.indexOf("--dir") + 1];
    const names = args.filter((_, index) => args[index - 1] === "--pattern");
    const writes = names.map((name) => writeFile(path.join(directory, name), `asset-${mocks.releaseByName[name]}`));

    void Promise.all(writes).then(() => done(null), done);
  },
}));
vi.mock("./release", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./release")>()),
  downloadReleaseAsset: async (assetId: number, target: string) => {
    if (assetId === mocks.missingAssetId) {
      throw new Error("404");
    }

    await writeFile(target, `asset-${assetId}`);
  },
}));
vi.mock("./youtube", () => ({
  publishToYoutube: async (_videoId: number, files: { thumb?: string }) => {
    const sent = files.thumb ? await readFile(files.thumb, "utf8") : "";

    mocks.sentThumbnail.push(sent);
  },
}));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/youtube", () => ({ accessToken: async () => "t", channelOfVideo: async () => "trinh-tham", getYoutubeAuth: async () => ({ refreshToken: "r" }) }));
vi.mock("@/lib/story/life-elder-hold", () => ({ hasLifeElderRewriteHold: async () => false }));
vi.mock("@/lib/crew/publish-evidence", () => ({ passesPublicationReview: () => true, PUBLICATION_REVIEW_REQUIRED: "review" }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: async () => ({ pass: 90 }) }));
vi.mock("@/lib/companion-schedule", () => ({ companionUploads: () => [] }));

beforeEach(() => {
  mocks.assets = { "long.mp4": 17, "thumbnail.jpg": 982919419 };
  mocks.releaseByName = { "thumbnail.jpg": 982828793, "thumbnail-moi.jpg": 982919419 };
  mocks.sentThumbnail = [];
  mocks.missingAssetId = 0;
  vi.stubEnv("GITHUB_REPOSITORY", "o/r");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("bìa gửi lên YouTube là bìa web đang hiện", () => {
  it.each([
    ["AC-7 [YC-3] đăng từ release: lấy theo id trong assets, không theo tên file", "ready", () => publishFromRelease(10116, true)],
    ["AC-7 [YC-3] đăng lại thay bản đã hẹn giờ: lấy theo id trong assets", "published", () => replaceOnYoutube(10116)],
  ])("%s", async (_name, status, send) => {
    mocks.status = status;

    await send();

    expect(mocks.sentThumbnail).toEqual(["asset-982919419"]);
  });

  it("AC-7 [YC-3] video không có bìa vẫn đăng, không gửi bìa", async () => {
    mocks.assets = { "long.mp4": 17 };
    mocks.releaseByName = {};

    await publishFromRelease(10116, true);

    expect(mocks.sentThumbnail).toEqual([""]);
  });

  it("AC-7 [YC-3] id bìa không còn trên release thì ném lỗi trước khi tải lên", async () => {
    mocks.missingAssetId = 982919419;

    await expect(publishFromRelease(10116, true)).rejects.toThrow("404");
    expect(mocks.sentThumbnail).toEqual([]);
  });

  it("AC-7 [YC-3] đăng lại mà id bìa không còn trên release thì ném lỗi, bản cũ trên YouTube còn nguyên", async () => {
    mocks.status = "published";
    mocks.missingAssetId = 982919419;

    await expect(replaceOnYoutube(10116)).rejects.toThrow("404");

    expect(mocks.sentThumbnail).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});
