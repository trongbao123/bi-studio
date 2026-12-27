import { access, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RenderSections } from "@/lib/flow/progress";
import { SECTION_PREVIEW_LIMITS } from "./constants/section-preview.constant";
import { ffmpegAbortable } from "./ffmpeg";
import { listReleaseAssets, removeReleaseAssets, uploadAssetWithSignal } from "./release";
import { clipLimitMs, dropSectionPreviews, SectionPreviews } from "./section-preview";

const stored = vi.hoisted(() => ({ assets: {} as Record<string, number> }));

vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: async () => [{ assets: stored.assets }] }) }) }) }));
vi.mock("./ffmpeg", () => ({ ffmpegAbortable: vi.fn() }));
vi.mock("./release", () => ({ uploadAssetWithSignal: vi.fn(), removeReleaseAssets: vi.fn(), listReleaseAssets: vi.fn() }));

const encode = vi.mocked(ffmpegAbortable);
const upload = vi.mocked(uploadAssetWithSignal);
const listed = vi.mocked(listReleaseAssets);
const remove = vi.mocked(removeReleaseAssets);
const dir = tmpdir();
const first = { index: 0, total: 2, start: 0, seconds: 114 };
const second = { index: 1, total: 2, start: 114, seconds: 90 };

/** Bản chụp mới nhất của `progress.sections` đã ghi qua tracker. */
function harness(releaseId: number | null = 5, limits?: { minClipMs: number; maxClipMs: number; settleMs: number; maxConsecutiveFailures: number }) {
  const snapshots: RenderSections[] = [];
  const track = {
    set: vi.fn((patch: { sections?: RenderSections }) => { if (patch.sections) snapshots.push(structuredClone(patch.sections)); }),
    log: vi.fn(),
  };
  const previews = new SectionPreviews({ videoId: 7, releaseId, soundtrack: "mix.m4a", dir, track, limits });

  return { previews, track, latest: () => snapshots.at(-1) };
}

/** Đưa một đoạn đã ghép vào hàng đợi clip. */
function finish(previews: SectionPreviews, index: number, seconds = 114) {
  const section = { index, total: 8, start: index * 114, seconds };
  previews.onStart(section);
  previews.onDone({ ...section, file: `section-${index}.mp4` });
}

/** Promise không bao giờ xong, kể cả khi bị huỷ. */
const hang = () => new Promise<never>(() => {});

const encoded = async ({ args }: { args: string[] }) => { await writeFile(args[args.length - 1], "mp4"); };

beforeEach(() => {
  listed.mockReset();
  listed.mockResolvedValue({});
  stored.assets = {};
  encode.mockReset();
  encode.mockImplementation(encoded);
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

    const { args, lowPriority, signal } = encode.mock.calls[0][0];
    expect(lowPriority).toBe(true);
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(args.join(" ")).toContain("-threads 1 -skip_loop_filter all -i section-0.mp4");
    expect(args.join(" ")).toContain("fps=12,scale=640:-2:flags=fast_bilinear");
    expect(args.join(" ")).toContain("-preset ultrafast");
    expect(args.join(" ")).toContain("-filter_threads 1");
    const sound = args.indexOf("mix.m4a");
    expect(args.slice(sound - 5, sound)).toEqual(["-ss", "228", "-t", "114", "-i"]);
    expect(args).toEqual(expect.arrayContaining(["section-0.mp4", "+faststart", "aac"]));
    expect(args.join(" ")).toContain("scale=640:");
    expect(path.basename(args[args.length - 1])).toBe("preview-01.mp4");
    expect(upload).toHaveBeenCalledWith({ videoId: 7, releaseId: 5, file: path.join(dir, "preview-01.mp4"), signal: expect.any(AbortSignal) });
    await expect(access(path.join(dir, "preview-01.mp4"))).rejects.toThrow();
    expect(latest()).toEqual({ total: 2, items: [expect.objectContaining({ i: 0, state: "done", file: "preview-01.mp4", assetId: 21 })] });
  });

  it("AC-4 [YC-1] mỗi lúc một clip, onDone không chờ clip", async () => {
    let release = () => {};
    encode.mockImplementationOnce(() => new Promise<void>(resolve => { release = () => resolve(); }));
    upload.mockResolvedValue(21);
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

describe("clip treo", () => {
  it("AC-18 [YC-1] trần mặc định: clip 90 đến 300 giây, settle 180 giây, tắt sau 3 lỗi", () => {
    expect(SECTION_PREVIEW_LIMITS).toEqual({ minClipMs: 90_000, maxClipMs: 300_000, settleMs: 180_000, maxConsecutiveFailures: 3 });
  });

  it("AC-18 [YC-1] trần một clip bằng thời lượng đoạn trong khoảng cho phép", () => {
    const limitOf = (seconds: number) => clipLimitMs({ seconds, limits: SECTION_PREVIEW_LIMITS });

    expect([limitOf(40), limitOf(240), limitOf(900)]).toEqual([90_000, 240_000, 300_000]);
  });

  it("AC-18 [YC-1] ffmpeg không bao giờ xong thì bị huỷ và clip kế vẫn chạy", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    encode.mockImplementationOnce(hang);
    const { previews, latest } = harness(5, { minClipMs: 20, maxClipMs: 4000, settleMs: 4500, maxConsecutiveFailures: 3 });

    finish(previews, 0, 0.02);
    finish(previews, 1);
    await previews.settle();

    expect(encode.mock.calls[0][0].signal.aborted).toBe(true);
    expect(latest()?.items[1]).toHaveProperty("assetId", 21);
    warn.mockRestore();
  });

  it("AC-18 [YC-1] upload treo cũng bị huỷ và file cục bộ bị xoá", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    upload.mockImplementationOnce(hang);
    const { previews } = harness(5, { minClipMs: 1000, maxClipMs: 1000, settleMs: 4500, maxConsecutiveFailures: 3 });

    finish(previews, 0);
    await previews.settle();

    expect(upload.mock.calls[0][0].signal?.aborted).toBe(true);
    await expect(access(path.join(dir, "preview-01.mp4"))).rejects.toThrow();
    warn.mockRestore();
  });

  it("AC-18 [YC-1] settle quá trần thì bỏ clip còn lại và trả về", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    encode.mockImplementation(hang);
    const { previews } = harness(5, { minClipMs: 60_000, maxClipMs: 60_000, settleMs: 30, maxConsecutiveFailures: 3 });

    finish(previews, 0);
    finish(previews, 1);
    await previews.settle();

    expect(encode).toHaveBeenCalledTimes(1);
    expect(encode.mock.calls[0][0].signal.aborted).toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("AC-19 [YC-1] 3 clip lỗi liên tiếp thì tắt clip cả lượt, đoạn vẫn ghi", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    encode.mockRejectedValue(new Error("ffmpeg"));
    const { previews, latest } = harness();

    for (const index of [0, 1, 2, 3, 4]) finish(previews, index);
    await previews.settle();

    expect(encode).toHaveBeenCalledTimes(3);
    expect(latest()?.items).toHaveLength(5);
    warn.mockRestore();
  });
});

describe("dropSectionPreviews", () => {
  it("AC-24 [YC-1] GitHub treo thì bỏ sau trần thời gian, không kẹt bước sau", async () => {
    vi.useFakeTimers();
    listed.mockImplementation(hang);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const dropped = dropSectionPreviews(7);
    await vi.advanceTimersByTimeAsync(60_000);

    await expect(dropped).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    vi.useRealTimers();
  });

  it("AC-24 [YC-1] dọn cả clip mồ côi chỉ có trên release", async () => {
    stored.assets = { "preview-01.mp4": 1 };
    listed.mockResolvedValue({ "preview-02.mp4": 2, "long.mp4": 3 });

    await dropSectionPreviews(7);

    expect(remove).toHaveBeenCalledWith(expect.objectContaining({ names: ["preview-01.mp4", "preview-02.mp4"] }));
  });

  it("AC-6 [YC-1] chỉ gỡ preview-NN.mp4, giữ asset khác", async () => {
    stored.assets = { "preview-01.mp4": 1, "preview-48.mp4": 2, "long.mp4": 3, "preview.mp4": 4, "thumbnail.jpg": 5 };

    await dropSectionPreviews(7);

    expect(remove).toHaveBeenCalledWith({ videoId: 7, names: ["preview-01.mp4", "preview-48.mp4"], assets: expect.objectContaining(stored.assets) });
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
