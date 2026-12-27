import { beforeEach, describe, expect, it, vi } from "vitest";
import { WEB_ARTIST_LEASE_MS, WEB_ARTIST_RETRY_AFTER_MS, WEB_IMAGE_MAX_BYTES } from "./constants/web-artist.constant";
import { WebArtistEventKind } from "./enums/WebArtistEventKind.enum";
import { WebArtistItemStatus } from "./enums/WebArtistItemStatus.enum";
import {
  WebArtistInputError, claimNextWebImage, clearWebArtistQueue, completeWebImage, dispatchReadyWebArt, listDoneWebImages, listWebImages,
  recordWebImageEvent, registerWebImages, webArtProgress, webArtProgressForDisplay, webArtistQueueState,
} from "./queue";
import type { WebArtistQueueDeps, WebArtistStore } from "./queue.types";
import { webArtistDispatchKey, webArtistItemKey, webArtistLeaseKey, type WebArtistItem, type WebImageRequest } from "./web-artist";

const routingMock = vi.hoisted(() => ({ isPrimary: vi.fn() }));

vi.mock("./routing", () => ({ isWebArtistPrimary: routingMock.isPrimary }));

/** Bộ nhớ giả thay `app_settings` — giữ đúng ngữ nghĩa lease/khoá/đánh dấu xong của store thật. */
function memoryStore(): WebArtistStore & { items: Map<string, WebArtistItem>; leases: Map<string, number>; locks: Set<string> } {
  const items = new Map<string, WebArtistItem>();
  const leases = new Map<string, number>();
  const locks = new Set<string>();
  const itemKey = (videoId: number, file: string) => webArtistItemKey(videoId, file);

  return {
    items,
    leases,
    locks,
    async listItems(videoIds) {
      const all = [...items.values()];

      return videoIds ? all.filter((item) => videoIds.includes(item.videoId)) : all;
    },
    async findImageItem(videoId, file) {
      return items.get(itemKey(videoId, file)) ?? null;
    },
    async upsertItems(list) {
      list.forEach((item) => items.set(itemKey(item.videoId, item.file), item));
    },
    async deleteItems(videoId, files) {
      files.forEach((file) => {
        items.delete(itemKey(videoId, file));
        leases.delete(webArtistLeaseKey(videoId, file));
      });
    },
    async markDone(videoId, file, assetId) {
      const item = items.get(itemKey(videoId, file));
      if (!item || item.status !== WebArtistItemStatus.Pending) {
        return false;
      }
      items.set(itemKey(videoId, file), { ...item, status: WebArtistItemStatus.Done, assetId });
      leases.delete(webArtistLeaseKey(videoId, file));

      return true;
    },
    async recordFailure(videoId, file, lastError) {
      const item = items.get(itemKey(videoId, file));
      if (!item || item.status !== WebArtistItemStatus.Pending) {
        return false;
      }
      items.set(itemKey(videoId, file), { ...item, attempts: item.attempts + 1, lastError });

      return true;
    },
    async tryClaimLease(videoId, file, now) {
      const key = webArtistLeaseKey(videoId, file);
      const claimedAt = leases.get(key);
      if (claimedAt !== undefined && claimedAt > now.getTime() - WEB_ARTIST_LEASE_MS) {
        return false;
      }
      leases.set(key, now.getTime());

      return true;
    },
    async refreshLease(videoId, file, now) {
      leases.set(webArtistLeaseKey(videoId, file), now.getTime());
    },
    async claimDispatchLock(videoId) {
      const key = webArtistDispatchKey(videoId);
      if (locks.has(key)) {
        return false;
      }
      locks.add(key);

      return true;
    },
    async releaseDispatchLock(videoId) {
      locks.delete(webArtistDispatchKey(videoId));
    },
    async deleteVideo(videoId) {
      [...items.values()].filter((item) => item.videoId === videoId).forEach((item) => {
        items.delete(itemKey(videoId, item.file));
        leases.delete(webArtistLeaseKey(videoId, item.file));
      });
      locks.delete(webArtistDispatchKey(videoId));
    },
  };
}

/** Ảnh JPEG giả lớn hơn ngưỡng. */
function jpeg(size = 10_001): Buffer {
  const bytes = Buffer.alloc(size);
  bytes.set([0xff, 0xd8, 0xff]);

  return bytes;
}

/** Yêu cầu vẽ mẫu. */
function request(file: string): WebImageRequest {
  return { file, prompt: `prompt ${file}`, width: 1280, height: 768 };
}

describe("hàng vẽ", () => {
  let store: ReturnType<typeof memoryStore>;
  let now: number;
  let deps: WebArtistQueueDeps;
  const upload = vi.fn(async () => 555);
  const dispatch = vi.fn(async () => true);
  const claimJob = async () => (await claimNextWebImage(deps)).job;

  beforeEach(() => {
    store = memoryStore();
    now = 1_000_000;
    upload.mockClear();
    dispatch.mockClear();
    dispatch.mockResolvedValue(true);
    deps = { store, upload, dispatch, now: () => new Date(now) };
  });

  it("AC-1: đăng ký 5 ảnh thiếu → 5 mục pending theo thứ tự", async () => {
    await registerWebImages(7, ["a", "b", "c", "d", "e"].map((name) => request(`long-img-${name}.jpg`)), deps);
    const items = await store.listItems([7]);
    expect(items).toHaveLength(5);
    expect(items.every((item) => item.status === WebArtistItemStatus.Pending)).toBe(true);
    expect(items.map((item) => item.order)).toEqual([0, 1, 2, 3, 4]);
  });

  it("AC-2: đăng ký lại chỉ còn mục thiếu, không trùng, giữ mục done, xoá khoá dispatch", async () => {
    await registerWebImages(7, [request("a.jpg"), request("b.jpg"), request("c.jpg")], deps);
    await completeWebImage({ videoId: 7, file: "a.jpg", bytes: jpeg(), contentType: "image/jpeg" }, deps);
    store.locks.add(webArtistDispatchKey(7));
    await registerWebImages(7, [request("b.jpg"), request("d.jpg")], deps);
    const items = await store.listItems([7]);
    expect(items.map((item) => item.file).sort()).toEqual(["a.jpg", "b.jpg", "d.jpg"]);
    expect(items.find((item) => item.file === "a.jpg")?.status).toBe(WebArtistItemStatus.Done);
    expect(store.locks.size).toBe(0);
  });

  it("AC-3: lease — hai lần liền không trùng mục, hết hạn thì giao lại", async () => {
    await registerWebImages(7, [request("a.jpg"), request("b.jpg")], deps);
    const first = await claimJob();
    const second = await claimJob();
    expect(first?.file).toBe("a.jpg");
    expect(second?.file).toBe("b.jpg");
    now += WEB_ARTIST_LEASE_MS + 1;
    expect((await claimJob())?.file).toBe("a.jpg");
  });

  it("AC-3: job mang prompt có chỉ thị khung và tiến độ", async () => {
    await registerWebImages(7, [request("a.jpg"), request("b.jpg")], deps);
    const job = await claimJob();
    expect(job).toMatchObject({ videoId: 7, file: "a.jpg", done: 0, total: 2 });
    expect(job?.prompt).toContain("prompt a.jpg");
    expect(job?.prompt).toContain("16:9");
  });

  it("AC-3: video nhỏ id đi trước, mục xong không giao lại", async () => {
    await registerWebImages(9, [request("z.jpg")], deps);
    await registerWebImages(7, [request("a.jpg")], deps);
    expect((await claimJob())?.videoId).toBe(7);
    await completeWebImage({ videoId: 7, file: "a.jpg", bytes: jpeg(), contentType: "image/jpeg" }, deps);
    expect((await claimJob())?.videoId).toBe(9);
  });

  it("AC-4: nhận ảnh hợp lệ → upload đúng tên (basename), mục done kèm assetId", async () => {
    await registerWebImages(7, [request("short/short-img-0.jpg"), request("b.jpg")], deps);
    const result = await completeWebImage({ videoId: 7, file: "short/short-img-0.jpg", bytes: jpeg(), contentType: "image/jpeg" }, deps);
    expect(upload).toHaveBeenCalledWith(expect.objectContaining({ videoId: 7, name: "short-img-0.jpg", contentType: "image/jpeg" }));
    expect(result).toEqual({ done: 1, total: 2, dispatched: false });
    expect((await listDoneWebImages(7, deps)).map((item) => [item.file, item.assetId])).toEqual([["short/short-img-0.jpg", 555]]);
  });

  it("AC-4: biên kích thước nhận 10_001 và 4_194_304 byte", async () => {
    await registerWebImages(7, [request("a.jpg"), request("b.jpg"), request("c.jpg")], deps);
    await completeWebImage({ videoId: 7, file: "a.jpg", bytes: jpeg(10_001), contentType: "image/jpeg" }, deps);
    await completeWebImage({ videoId: 7, file: "b.jpg", bytes: jpeg(WEB_IMAGE_MAX_BYTES), contentType: "image/jpeg" }, deps);
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("AC-4: từ chối đúng mã, mục vẫn pending", async () => {
    await registerWebImages(7, [request("a.jpg")], deps);
    const attempt = (input: { file?: string; bytes?: Buffer }) =>
      completeWebImage({ videoId: 7, file: input.file ?? "a.jpg", bytes: input.bytes ?? jpeg(), contentType: "image/jpeg" }, deps).catch((e: unknown) => (e as WebArtistInputError).status);
    expect(await attempt({ bytes: jpeg(10_000) })).toBe(415);
    expect(await attempt({ bytes: Buffer.from("<html>".padEnd(20_000, " ")) })).toBe(415);
    expect(await attempt({ bytes: jpeg(WEB_IMAGE_MAX_BYTES + 1) })).toBe(413);
    expect(await attempt({ file: "../x.jpg" })).toBe(400);
    expect(await attempt({ file: "khong-co.jpg" })).toBe(404);
    expect(upload).not.toHaveBeenCalled();
    expect((await store.findImageItem(7, "a.jpg"))?.status).toBe(WebArtistItemStatus.Pending);
  });

  it("AC-4: mục đã done → 409; GitHub lỗi → 502 và mục vẫn pending", async () => {
    await registerWebImages(7, [request("a.jpg"), request("b.jpg")], deps);
    upload.mockRejectedValueOnce(new Error("boom"));
    const failed = await completeWebImage({ videoId: 7, file: "a.jpg", bytes: jpeg(), contentType: "image/jpeg" }, deps).catch((e: unknown) => e as WebArtistInputError);
    expect((failed as WebArtistInputError).status).toBe(502);
    expect((await store.findImageItem(7, "a.jpg"))?.status).toBe(WebArtistItemStatus.Pending);
    await completeWebImage({ videoId: 7, file: "a.jpg", bytes: jpeg(), contentType: "image/jpeg" }, deps);
    const again = await completeWebImage({ videoId: 7, file: "a.jpg", bytes: jpeg(), contentType: "image/jpeg" }, deps).catch((e: unknown) => e as WebArtistInputError);
    expect((again as WebArtistInputError).status).toBe(409);
  });

  it("AC-5: mục cuối xong → dispatch đúng 1 lần, gọi lại không dispatch nữa", async () => {
    await registerWebImages(7, [request("a.jpg"), request("b.jpg")], deps);
    await completeWebImage({ videoId: 7, file: "a.jpg", bytes: jpeg(), contentType: "image/jpeg" }, deps);
    expect(dispatch).not.toHaveBeenCalled();
    const last = await completeWebImage({ videoId: 7, file: "b.jpg", bytes: jpeg(), contentType: "image/jpeg" }, deps);
    expect(last.dispatched).toBe(true);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(7);
    await dispatchReadyWebArt(deps);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it("AC-5: dispatch lỗi → xoá khoá, dispatchReadyWebArt thử lại đúng 1 lần", async () => {
    await registerWebImages(7, [request("a.jpg")], deps);
    dispatch.mockRejectedValueOnce(new Error("GitHub 500"));
    const result = await completeWebImage({ videoId: 7, file: "a.jpg", bytes: jpeg(), contentType: "image/jpeg" }, deps);
    expect(result.dispatched).toBe(false);
    expect(store.locks.size).toBe(0);
    await dispatchReadyWebArt(deps);
    expect(dispatch).toHaveBeenCalledTimes(2);
    await dispatchReadyWebArt(deps);
    expect(dispatch).toHaveBeenCalledTimes(2);
  });

  it("AC-5: dispatch trả false (thiếu GH_TOKEN) → xoá khoá để thử lại sau", async () => {
    await registerWebImages(7, [request("a.jpg")], deps);
    dispatch.mockResolvedValueOnce(false);
    const result = await completeWebImage({ videoId: 7, file: "a.jpg", bytes: jpeg(), contentType: "image/jpeg" }, deps);
    expect(result.dispatched).toBe(false);
    expect(store.locks.size).toBe(0);
  });

  it("event: tăng attempts, ghi lỗi cắt 500 ký tự, mục nghỉ 10 phút", async () => {
    await registerWebImages(7, [request("a.jpg"), request("b.jpg")], deps);
    await claimJob();
    await recordWebImageEvent({ videoId: 7, file: "a.jpg", kind: WebArtistEventKind.Failed, message: "x".repeat(900) }, deps);
    const item = await store.findImageItem(7, "a.jpg");
    expect(item?.attempts).toBe(1);
    expect(item?.lastError).toHaveLength(500);
    expect((await claimJob())?.file).toBe("b.jpg");
    now += WEB_ARTIST_LEASE_MS + 1;
    expect((await claimJob())?.file).toBe("a.jpg");
  });

  it("event với mục không tồn tại: bỏ qua, không ném", async () => {
    await expect(recordWebImageEvent({ videoId: 7, file: "khong.jpg", kind: WebArtistEventKind.Limit, message: "hết" }, deps)).resolves.toBeUndefined();
  });

  it("AC-3: job mang width, height và tỉ lệ khung đúng với mục (extension không tự đoán)", async () => {
    await registerWebImages(7, [{ file: "tall.jpg", prompt: "p", width: 768, height: 1408 }], deps);
    expect(await claimJob()).toMatchObject({ width: 768, height: 1408, aspect: "9:16" });
  });

  it("AC-3: hết việc thật → waiting 0; còn mục nhưng đang bị giữ → waiting n kèm retryAfterMs", async () => {
    expect(await claimNextWebImage(deps)).toEqual({ job: null, waiting: 0, retryAfterMs: WEB_ARTIST_RETRY_AFTER_MS });
    await registerWebImages(7, [request("a.jpg"), request("b.jpg")], deps);
    await claimJob();
    await claimJob();
    expect(await claimNextWebImage(deps)).toEqual({ job: null, waiting: 2, retryAfterMs: WEB_ARTIST_RETRY_AFTER_MS });
  });

  it("claimNextWebImage chỉ giao việc, không dispatch render (một hàm một việc)", async () => {
    await registerWebImages(7, [request("a.jpg")], deps);
    dispatch.mockResolvedValueOnce(false);
    await completeWebImage({ videoId: 7, file: "a.jpg", bytes: jpeg(), contentType: "image/jpeg" }, deps);
    expect(dispatch).toHaveBeenCalledTimes(1);
    await claimNextWebImage(deps);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it("lease dài hơn chu kỳ vẽ xấu nhất của extension (tải tab 60s + ping 20s + chờ vẽ 8 phút + upload)", () => {
    const worstCycleMs = 60_000 + 20_000 + 8 * 60_000;
    expect(WEB_ARTIST_LEASE_MS).toBeGreaterThanOrEqual(worstCycleMs + 120_000);
  });

  it("event tới sau khi mục đã done: bỏ qua, không đổi attempts/lỗi, không làm mới lease", async () => {
    await registerWebImages(7, [request("a.jpg"), request("b.jpg")], deps);
    await completeWebImage({ videoId: 7, file: "a.jpg", bytes: jpeg(), contentType: "image/jpeg" }, deps);
    await recordWebImageEvent({ videoId: 7, file: "a.jpg", kind: WebArtistEventKind.Failed, message: "trễ" }, deps);
    const item = await store.findImageItem(7, "a.jpg");
    expect(item).toMatchObject({ status: WebArtistItemStatus.Done, assetId: 555, attempts: 0 });
    expect(item?.lastError).toBeUndefined();
    expect(store.leases.size).toBe(0);
  });

  it("tiến độ, trạng thái, xoá hàng", async () => {
    await registerWebImages(7, [request("a.jpg"), request("b.jpg")], deps);
    await completeWebImage({ videoId: 7, file: "a.jpg", bytes: jpeg(), contentType: "image/jpeg" }, deps);
    expect((await webArtProgress([7, 8], deps)).get(7)).toEqual({ done: 1, total: 2 });
    expect((await webArtProgress([7, 8], deps)).has(8)).toBe(false);
    expect(await webArtistQueueState(7, deps)).toEqual({ pending: 1, total: 2 });
    await clearWebArtistQueue(7, deps);
    expect(await webArtistQueueState(7, deps)).toEqual({ pending: 0, total: 0 });
  });
});

describe("webArtProgressForDisplay: UI chỉ thấy tiến độ vẽ khi web đứng đầu routing", () => {
  const displayDeps = async (): Promise<WebArtistQueueDeps> => {
    const store = memoryStore();
    const deps: WebArtistQueueDeps = { store, upload: vi.fn(), dispatch: vi.fn(), now: () => new Date() };
    await registerWebImages(7, [request("long-img-0.jpg")], deps);

    return deps;
  };

  it("web đứng đầu → trả tiến độ như webArtProgress", async () => {
    routingMock.isPrimary.mockResolvedValue(true);

    expect((await webArtProgressForDisplay([7], await displayDeps())).get(7)).toEqual({ done: 0, total: 1 });
  });

  it("web không đứng đầu → không có tiến độ nào (UI không báo mở extension)", async () => {
    routingMock.isPrimary.mockResolvedValue(false);

    expect((await webArtProgressForDisplay([7], await displayDeps())).size).toBe(0);
  });
});

describe("listWebImages: hàng vẽ cho màn tiến độ (RENDER-PROGRESS)", () => {
  const seeded = async (): Promise<WebArtistQueueDeps> => {
    const deps: WebArtistQueueDeps = { store: memoryStore(), upload: vi.fn(), dispatch: vi.fn(), now: () => new Date() };
    await registerWebImages(7, [request("long-img-0.jpg")], deps);

    return deps;
  };

  it("AC-23 [YC-1] web đứng đầu thì trả cả mục chờ lẫn mục xong", async () => {
    routingMock.isPrimary.mockResolvedValue(true);

    expect(await listWebImages({ videoId: 7, deps: await seeded() })).toEqual([expect.objectContaining({ file: "long-img-0.jpg" })]);
  });

  it("AC-23 [YC-1] nguồn vẽ không phải web thì rỗng", async () => {
    routingMock.isPrimary.mockResolvedValue(false);

    expect(await listWebImages({ videoId: 7, deps: await seeded() })).toEqual([]);
  });
});
