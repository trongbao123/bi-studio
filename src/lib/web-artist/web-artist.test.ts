import { describe, expect, it } from "vitest";
import {
  WebArtistPendingError, chatPromptFor, isSafeRenderFile, isValidImageBytes, planWebRegistration, summarizeWebArt,
  webArtistDispatchKey, webArtistItemKey, webArtistLeaseKey, type WebArtistItem, type WebImageRequest,
} from "./web-artist";
import { WebArtistItemStatus } from "./enums/WebArtistItemStatus.enum";

/** Dựng buffer ảnh giả có chữ ký đầu và độ dài cho trước. */
function fakeImage(signature: number[], size: number, offset = 0): Buffer {
  const bytes = Buffer.alloc(size);
  bytes.set(signature, offset);

  return bytes;
}

/** Một mục hàng vẽ mẫu. */
function item(file: string, status: WebArtistItemStatus, order = 0): WebArtistItem {
  return { videoId: 7, file, prompt: `p-${file}`, width: 1280, height: 768, order, status, attempts: 2, lastError: "x" };
}

/** Một yêu cầu vẽ mẫu. */
function request(file: string): WebImageRequest {
  return { file, prompt: `new-${file}`, width: 1280, height: 768 };
}

describe("isValidImageBytes (AC-4)", () => {
  const jpeg = [0xff, 0xd8, 0xff];
  const png = [0x89, 0x50, 0x4e, 0x47];
  it("nhận JPEG/PNG/WebP lớn hơn 10_000 byte", () => {
    expect(isValidImageBytes(fakeImage(jpeg, 10_001))).toBe(true);
    expect(isValidImageBytes(fakeImage(png, 10_001))).toBe(true);
    expect(isValidImageBytes(fakeImage([0x57, 0x45, 0x42, 0x50], 10_001, 8))).toBe(true);
  });
  it("từ chối file lớn đủ nhưng chữ ký lạ", () => {
    expect(isValidImageBytes(fakeImage([0x47, 0x49, 0x46], 20_000))).toBe(false);
  });
  it("từ chối đúng 10_000 byte, HTML và buffer rỗng", () => {
    expect(isValidImageBytes(fakeImage(jpeg, 10_000))).toBe(false);
    expect(isValidImageBytes(Buffer.from("<html>".padEnd(20_000, " ")))).toBe(false);
    expect(isValidImageBytes(Buffer.alloc(0))).toBe(false);
  });
});

describe("isSafeRenderFile (AC-4)", () => {
  it("nhận đường dẫn tương đối .jpg", () => {
    expect(isSafeRenderFile("long-img-3.jpg")).toBe(true);
    expect(isSafeRenderFile("short/short-img-0.jpg")).toBe(true);
  });
  it("từ chối .., đường dẫn tuyệt đối, ký tự lạ, đuôi khác", () => {
    expect(isSafeRenderFile("../x.jpg")).toBe(false);
    expect(isSafeRenderFile("a/../x.jpg")).toBe(false);
    expect(isSafeRenderFile("/etc/x.jpg")).toBe(false);
    expect(isSafeRenderFile("a b.jpg")).toBe(false);
    expect(isSafeRenderFile("a\\b.jpg")).toBe(false);
    expect(isSafeRenderFile("x.png")).toBe(false);
  });
});

describe("chatPromptFor", () => {
  it("giữ prompt gốc và thêm chỉ thị khung theo hướng ảnh", () => {
    const landscape = chatPromptFor(request("a.jpg"));
    const portrait = chatPromptFor({ ...request("a.jpg"), width: 768, height: 1408 });
    expect(landscape).toContain("new-a.jpg");
    expect(landscape).toContain("16:9");
    expect(portrait).toContain("9:16");
  });
});

describe("planWebRegistration (AC-2)", () => {
  it("thay mục pending, giữ done, xoá pending cũ không còn cần", () => {
    const existing = [item("A.jpg", WebArtistItemStatus.Done), item("B.jpg", WebArtistItemStatus.Pending), item("X.jpg", WebArtistItemStatus.Pending)];
    const plan = planWebRegistration({ videoId: 7, existing, requests: [request("B.jpg"), request("C.jpg")] });
    expect(plan.upserts.map((x) => x.file)).toEqual(["B.jpg", "C.jpg"]);
    expect(plan.upserts.every((x) => x.status === WebArtistItemStatus.Pending && x.attempts === 0)).toBe(true);
    expect(plan.upserts.map((x) => x.order)).toEqual([0, 1]);
    expect(plan.upserts[0].prompt).toBe("new-B.jpg");
    expect(plan.deletes).toEqual(["X.jpg"]);
  });
  it("mục done được liệt kê lại thì reset về pending", () => {
    const plan = planWebRegistration({ videoId: 7, existing: [item("A.jpg", WebArtistItemStatus.Done)], requests: [request("A.jpg")] });
    expect(plan.upserts[0].status).toBe(WebArtistItemStatus.Pending);
    expect(plan.upserts[0].assetId).toBeUndefined();
    expect(plan.deletes).toEqual([]);
  });
});

describe("summarizeWebArt (AC-7)", () => {
  it("đếm done trên tổng", () => {
    const items = [item("A.jpg", WebArtistItemStatus.Done), item("B.jpg", WebArtistItemStatus.Pending)];
    expect(summarizeWebArt(items)).toEqual({ done: 1, total: 2 });
    expect(summarizeWebArt([])).toEqual({ done: 0, total: 0 });
  });
});

describe("khoá app_settings", () => {
  it("ba khoá khác tiền tố, cùng videoId + file", () => {
    expect(webArtistItemKey(7, "long-img-1.jpg")).toBe("web_artist:7:long-img-1.jpg");
    expect(webArtistLeaseKey(7, "long-img-1.jpg")).toBe("web_artist_lease:7:long-img-1.jpg");
    expect(webArtistDispatchKey(7)).toBe("web_artist_dispatch:7");
  });
});

describe("WebArtistPendingError (AC-1)", () => {
  it("mang danh sách yêu cầu, thông điệp nêu số ảnh", () => {
    const error = new WebArtistPendingError([request("a.jpg"), request("b.jpg")]);
    expect(error.requests).toHaveLength(2);
    expect(error.message).toContain("2");
    expect(error).toBeInstanceOf(Error);
  });
});
