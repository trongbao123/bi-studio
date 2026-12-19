import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebArtistPendingError, type WebArtistItem, type WebImageRequest } from "@/lib/web-artist/web-artist";
import { WebArtistItemStatus } from "@/lib/web-artist/enums/WebArtistItemStatus.enum";
import { deferForWebArtist, holdForWebArtist, prepareOrGatherWebImages, restoreWebArtistImages, saveWebArtistRequests, webArtistPrimary } from "./web-artist";

const mocks = vi.hoisted(() => ({
  register: vi.fn(),
  listDone: vi.fn(),
  download: vi.fn(),
  routing: vi.fn(),
  notify: vi.fn(),
  dbSet: vi.fn(),
}));

vi.mock("@/lib/web-artist/queue", () => ({ registerWebImages: mocks.register, listDoneWebImages: mocks.listDone }));
vi.mock("./release", () => ({ downloadReleaseAsset: mocks.download }));
vi.mock("./images", () => ({ imageRouting: mocks.routing }));
vi.mock("@/lib/notify", () => ({ notify: mocks.notify, WEB_URL: "https://studio.test" }));
vi.mock("@/db", () => ({
  db: () => ({
    update: () => ({
      set: (value: unknown) => {
        mocks.dbSet(value);
        return { where: async () => undefined };
      },
    }),
  }),
}));

/** Ảnh JPEG giả với số byte cho trước. */
function jpegBytes(size: number): Buffer {
  const bytes = Buffer.alloc(size);
  bytes.set([0xff, 0xd8, 0xff]);

  return bytes;
}

describe("pipeline/web-artist", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "web-artist-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    vi.resetAllMocks();
  });

  /** Yêu cầu vẽ cho `long-img-<i>.jpg` trong thư mục thử. */
  const requestOf = (index: number): WebImageRequest => ({ file: path.join(dir, `long-img-${index}.jpg`), prompt: `cảnh ${index}`, width: 1280, height: 768 });

  describe("webArtistPrimary", () => {
    it("route đầu là web → true; route đầu khác → false", async () => {
      mocks.routing.mockResolvedValueOnce([{ provider: "web", model: "" }, { provider: "grok", model: "" }]);
      expect(await webArtistPrimary()).toBe(true);
      mocks.routing.mockResolvedValueOnce([{ provider: "grok", model: "" }, { provider: "web", model: "" }]);
      expect(await webArtistPrimary()).toBe(false);
    });
  });

  describe("holdForWebArtist (AC-1, AC-2)", () => {
    it("AC-1: 5 yêu cầu, chưa có file → ném sentinel đủ 5 mục (file, prompt, rộng, cao)", async () => {
      const requests = [0, 1, 2, 3, 4].map(requestOf);
      const error = await holdForWebArtist(requests).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(WebArtistPendingError);
      expect((error as WebArtistPendingError).requests).toEqual(requests);
    });

    it("AC-2: 2/5 file hợp lệ → chỉ còn 3 mục; biên 10_000 byte vẫn thiếu, 10_001 là đủ", async () => {
      await writeFile(requestOf(0).file, jpegBytes(10_001));
      await writeFile(requestOf(1).file, jpegBytes(10_000));
      await writeFile(requestOf(2).file, jpegBytes(10_001));
      const error = await holdForWebArtist([0, 1, 2, 3, 4].map(requestOf)).catch((e: unknown) => e);
      expect((error as WebArtistPendingError).requests.map((r) => path.basename(r.file))).toEqual(["long-img-1.jpg", "long-img-3.jpg", "long-img-4.jpg"]);
    });

    it("đủ ảnh hợp lệ → không ném", async () => {
      await writeFile(requestOf(0).file, jpegBytes(20_000));
      await expect(holdForWebArtist([requestOf(0)])).resolves.toBeUndefined();
    });

    it("file HTML lưu nhầm không tính là ảnh", async () => {
      await writeFile(requestOf(0).file, "<html>".padEnd(20_000, " "));
      await expect(holdForWebArtist([requestOf(0)])).rejects.toBeInstanceOf(WebArtistPendingError);
    });
  });

  describe("saveWebArtistRequests (AC-1)", () => {
    it("đổi file tuyệt đối thành tương đối với dir, đăng ký đủ 5 mục, loại file ngoài dir", async () => {
      const inside = [0, 1, 2, 3, 4].map(requestOf);
      const nested: WebImageRequest = { ...requestOf(5), file: path.join(dir, "short", "short-img-0.jpg") };
      const outside: WebImageRequest = { ...requestOf(6), file: path.join(tmpdir(), "ngoai-dir.jpg") };
      const error = new WebArtistPendingError([...inside, nested, outside]);
      const registered = await saveWebArtistRequests(7, dir, error);
      expect(registered).toBe(6);
      const [videoId, saved] = mocks.register.mock.calls[0] as [number, WebImageRequest[]];
      expect(videoId).toBe(7);
      expect(saved.map((r) => r.file)).toEqual(["long-img-0.jpg", "long-img-1.jpg", "long-img-2.jpg", "long-img-3.jpg", "long-img-4.jpg", "short/short-img-0.jpg"]);
      expect(saved[0]).toMatchObject({ prompt: "cảnh 0", width: 1280, height: 768 });
    });
  });

  describe("restoreWebArtistImages", () => {
    /** Mục done giả của hàng vẽ. */
    const doneItem = (file: string, assetId: number): WebArtistItem => ({
      videoId: 7, file, prompt: "p", width: 1280, height: 720, order: 0, status: WebArtistItemStatus.Done, assetId, attempts: 0,
    });

    it("tải mục done chưa có local theo assetId, bỏ qua file đã hợp lệ", async () => {
      await writeFile(path.join(dir, "long-img-0.jpg"), jpegBytes(20_000));
      mocks.listDone.mockResolvedValue([doneItem("long-img-0.jpg", 11), doneItem("thumbnail-a-abc-src.jpg", 12), doneItem("short/short-img-1.jpg", 13)]);
      mocks.download.mockImplementation(async (_id: number, file: string) => {
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(file, jpegBytes(20_000));
      });
      const restored = await restoreWebArtistImages(7, dir);
      expect(restored).toBe(2);
      expect(mocks.download).toHaveBeenCalledTimes(2);
      expect(mocks.download).toHaveBeenCalledWith(12, path.join(dir, "thumbnail-a-abc-src.jpg"));
      expect(mocks.download).toHaveBeenCalledWith(13, path.join(dir, "short/short-img-1.jpg"));
      expect((await readFile(path.join(dir, "short", "short-img-1.jpg"))).length).toBe(20_000);
    });

    it("tải lỗi một ảnh → bỏ qua ảnh đó (sẽ đăng ký lại), không ném", async () => {
      mocks.listDone.mockResolvedValue([doneItem("long-img-0.jpg", 11)]);
      mocks.download.mockRejectedValue(new Error("502"));
      await expect(restoreWebArtistImages(7, dir)).resolves.toBe(0);
    });
  });

  describe("prepareOrGatherWebImages (nhánh radio)", () => {
    it("bước chuẩn bị chờ vẽ → gộp thêm ảnh nền còn thiếu, bỏ ảnh nền đã có", async () => {
      await writeFile(requestOf(2).file, jpegBytes(20_000));
      const prepare = async () => {
        throw new WebArtistPendingError([requestOf(0)]);
      };
      const error = await prepareOrGatherWebImages(prepare, async () => [requestOf(1), requestOf(2)]).catch((e: unknown) => e);
      expect((error as WebArtistPendingError).requests.map((r) => path.basename(r.file))).toEqual(["long-img-0.jpg", "long-img-1.jpg"]);
    });

    it("chuẩn bị xong thì trả kết quả, không đụng ảnh nền", async () => {
      const loadBackdrops = vi.fn();
      await expect(prepareOrGatherWebImages(async () => "xong", loadBackdrops)).resolves.toBe("xong");
      expect(loadBackdrops).not.toHaveBeenCalled();
    });

    it("lỗi khác được ném nguyên", async () => {
      const boom = new Error("boom");
      await expect(prepareOrGatherWebImages(async () => Promise.reject(boom), async () => [])).rejects.toBe(boom);
    });
  });

  describe("deferForWebArtist (AC-1)", () => {
    it("đăng ký hàng vẽ, giữ queued kèm thông điệp chờ (không failed), báo chủ kênh", async () => {
      const track = { pause: vi.fn(async () => undefined) };
      const pending = new WebArtistPendingError([requestOf(0), requestOf(1)]);
      await deferForWebArtist({ videoId: 7, dir, pending, chapterNumber: 3, runUrl: null, track });
      expect(mocks.register).toHaveBeenCalledTimes(1);
      expect(mocks.dbSet).toHaveBeenCalledWith(expect.objectContaining({ status: "queued", error: expect.stringContaining("Chờ vẽ ảnh trên trình duyệt: 2 ảnh") }));
      expect(track.pause).toHaveBeenCalledWith(expect.stringContaining("2 ảnh"));
      expect(mocks.notify).toHaveBeenCalledWith(expect.stringContaining("Video #7 chờ vẽ 2 ảnh"));
    });
  });
});
