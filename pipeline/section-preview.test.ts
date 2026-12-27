import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ffmpeg } from "./ffmpeg";
import { removeReleaseAssets, uploadAsset } from "./release";
import { dropSectionPreviews, SectionPreviews } from "./section-preview";

const stored = vi.hoisted(() => ({ assets: {} as Record<string, number> }));

vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: async () => [{ assets: stored.assets }] }) }) }) }));
vi.mock("./ffmpeg", () => ({ ffmpeg: vi.fn() }));
vi.mock("./release", () => ({ uploadAsset: vi.fn(), removeReleaseAssets: vi.fn() }));

const encode = vi.mocked(ffmpeg);
const upload = vi.mocked(uploadAsset);
const remove = vi.mocked(removeReleaseAssets);
const dir = tmpdir();
const first = { index: 0, total: 2, start: 0, seconds: 114 };
const second = { index: 1, total: 2, start: 114, seconds: 90 };

/** Bản chụp mới nhất của `progress.sections` đã ghi qua tracker. */
function harness(releaseId: number | null = 5) {
  const snapshots: { total: number; items: Record<string, unknown>[] }[] = [];
  const track = {
    set: vi.fn((patch: { sections?: (typeof snapshots)[number] }) => { if (patch.sections) snapshots.push(structuredClone(patch.sections)); }),
    log: vi.fn(),
  };
  const previews = new SectionPreviews({ videoId: 7, releaseId, soundtrack: "mix.m4a", dir, track });

  return { previews, track, latest: () => snapshots.at(-1) };
}

beforeEach(() => {
  stored.assets = {};
  encode.mockReset();
  encode.mockImplementation(async args => { await writeFile(args[args.length - 1], "mp4"); });
  upload.mockReset();
  upload.mockResolvedValue(21);
  remove.mockReset();
});

describe("SectionPreviews", () => {
  it("AC-4 [YC-1] ghép hình đoạn với đúng lát tiếng, thu 640, faststart và ghi asset", async () => {
    const { previews, latest } = harness();

    previews.onStart(first);
    previews.onDone({ ...first, start: 228, file: "section-0.mp4" });
    await previews.settle();

    const args = encode.mock.calls[0][0];
    const sound = args.indexOf("mix.m4a");
    expect(args.slice(sound - 5, sound)).toEqual(["-ss", "228", "-t", "114", "-i"]);
    expect(args).toEqual(expect.arrayContaining(["section-0.mp4", "+faststart", "aac"]));
    expect(args.join(" ")).toContain("scale=640:");
    expect(path.basename(args[args.length - 1])).toBe("preview-01.mp4");
    expect(upload).toHaveBeenCalledWith(7, 5, path.join(dir, "preview-01.mp4"));
    expect(latest()).toEqual({ total: 2, items: [expect.objectContaining({ i: 0, state: "done", file: "preview-01.mp4", assetId: 21 })] });
  });

  it("AC-4 [YC-1] mỗi lúc một clip, onDone không chờ clip", async () => {
    let release = () => {};
    encode.mockImplementationOnce(() => new Promise<void>(resolve => { release = () => resolve(); }));
    const { previews } = harness();

    previews.onStart(first);
    previews.onDone({ ...first, file: "section-0.mp4" });
    previews.onStart(second);
    previews.onDone({ ...second, file: "section-1.mp4" });
    await vi.waitFor(() => expect(encode).toHaveBeenCalledTimes(1));
    release();
    await previews.settle();

    expect(encode).toHaveBeenCalledTimes(2);
  });

  it("AC-5 [YC-1] clip lỗi chỉ cảnh báo, đoạn vẫn xong và clip sau vẫn tạo", async () => {
    upload.mockRejectedValueOnce(new Error("422"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { previews, latest } = harness();

    for (const section of [first, second]) {
      previews.onStart(section);
      previews.onDone({ ...section, file: `section-${section.index}.mp4` });
    }
    await expect(previews.settle()).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalled();
    expect(latest()?.items.map(item => item.state)).toEqual(["done", "done"]);
    expect(latest()?.items[0]).not.toHaveProperty("assetId");
    expect(latest()?.items[1]).toHaveProperty("assetId", 21);
    warn.mockRestore();
  });

  it("AC-3 [YC-1] đoạn lỗi thành error, đoạn trước giữ nguyên", async () => {
    const { previews, latest } = harness(null);

    previews.onStart(first);
    previews.onDone({ ...first, file: "section-0.mp4" });
    previews.onStart(second);
    previews.onError(second);
    await previews.settle();

    expect(latest()?.items.map(item => item.state)).toEqual(["done", "error"]);
    expect(encode).not.toHaveBeenCalled();
  });
});

describe("dropSectionPreviews", () => {
  it("AC-6 [YC-1] chỉ gỡ preview-NN.mp4, giữ asset khác", async () => {
    stored.assets = { "preview-01.mp4": 1, "preview-48.mp4": 2, "long.mp4": 3, "preview.mp4": 4, "thumbnail.jpg": 5 };

    await dropSectionPreviews(7);

    expect(remove).toHaveBeenCalledWith({ videoId: 7, names: ["preview-01.mp4", "preview-48.mp4"], assets: stored.assets });
  });

  it("AC-17 [YC-1] gỡ clip thất bại chỉ cảnh báo, không ném", async () => {
    stored.assets = { "preview-01.mp4": 1, "long.mp4": 3 };
    remove.mockRejectedValue(new Error("500"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(dropSectionPreviews(7)).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
