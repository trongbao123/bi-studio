import { describe, expect, it } from "vitest";
import { FILM_READY_REALMS, IMPLEMENTED_REALMS } from "@/lib/scene3d/xianxia/realm";
import { clipFrameCount, describeDragonSource, formatPageConsole, parseXianxiaClipArg, parseXianxiaPosterArg, parseXianxiaShotArg, posterWebpArgs, routeResponse, shotFileName, XIANXIA_FRAME_TIMEOUT_MS } from "./xianxia-clip";
import { bundleBrowserEntry } from "./three-browser";

const BUNDLE_TIMEOUT_MS = 60_000;
const MIN_BUNDLE_BYTES = 100_000;

describe("parse lệnh xianxiashot", () => {
  it("mặc định 1920x1080, supersample 1", () => {
    expect(parseXianxiaShotArg("xianxiashot:stage:6")).toEqual({ scene: "stage", atSec: 6, width: 1920, height: 1080, supersample: 1 });
  });

  it("nhận 4K và cõi có sẵn", () => {
    expect(parseXianxiaShotArg("xianxiashot:tien-canh:3:3840x2160")).toEqual({ scene: "tien-canh", atSec: 3, width: 3840, height: 2160, supersample: 1 });
  });

  it("giây là số thực", () => {
    expect(parseXianxiaShotArg("xianxiashot:stage:2.5").atSec).toBe(2.5);
  });

  it("nhận Dung nham là cõi quay phim được, cả khi chuyển cảnh từ Trận pháp", () => {
    expect(parseXianxiaClipArg("xianxiaclip:dung-nham:5")).toMatchObject({ realm: "dung-nham", seconds: 5 });
    expect(parseXianxiaClipArg("xianxiaclip:tran-phap~dung-nham:4")).toMatchObject({ realm: "tran-phap", transitionTo: "dung-nham", seconds: 4 });
  });

  it("nhận Trận pháp là cõi quay phim được, cả khi chuyển cảnh từ Biển mây", () => {
    expect(parseXianxiaClipArg("xianxiaclip:tran-phap:5")).toMatchObject({ realm: "tran-phap", seconds: 5 });
    expect(parseXianxiaClipArg("xianxiaclip:bien-may~tran-phap:4")).toMatchObject({ realm: "bien-may", transitionTo: "tran-phap", seconds: 4 });
  });

  it("nhận <A>~<B>: chuyển cảnh sang cõi B quay phim được", () => {
    expect(parseXianxiaShotArg("xianxiashot:tien-canh~tien-canh:2.5")).toEqual({ scene: "tien-canh", transitionTo: "tien-canh", atSec: 2.5, width: 1920, height: 1080, supersample: 1 });
    expect(parseXianxiaShotArg("xianxiashot:tien-canh:2.5")).not.toHaveProperty("transitionTo");
  });

  it.each(["xianxiashot:stage~tien-canh:6", "xianxiashot:tien-canh~la:6", "xianxiashot:tien-canh~stage:6"])("%s ném lỗi kèm cú pháp đúng", (arg) => {
    expect(() => parseXianxiaShotArg(arg)).toThrow(/xianxiashot:<scene>\[~<realm>\]/);
  });

  it.each(["xianxiashot:la:6", "xianxiashot:stage:-1", "xianxiashot:stage:601", "xianxiashot:stage:abc", "xianxiashot:stage:6:1921x1080", "xianxiashot:stage:6:100x100", "xianxiashot:stage:6:8000x1080", "xianxiashot:stage", "xianxiashot:stage:6:1920x1080:9", "xianxiashot:stage:0x10", "xianxiashot:stage:1e2"])("%s ném lỗi kèm cú pháp đúng", (arg) => {
    expect(() => parseXianxiaShotArg(arg)).toThrow(/xianxiashot:<scene>\[~<realm>\]:<giây>\[:<W>x<H>\]/);
  });
});

describe("gói trình duyệt xianxia", () => {
  it("entry đóng gói được bằng esbuild (chặn hồi quy alias jsm)", async () => {
    const bundle = await bundleBrowserEntry("src/lib/scene3d/xianxia/entry.ts");
    expect(bundle.length).toBeGreaterThan(MIN_BUNDLE_BYTES);
    expect(bundle).toContain("initXianxia");
  }, BUNDLE_TIMEOUT_MS);
});

describe("nguồn rồng và console trang", () => {
  it("rồng mô hình: log ngắn; rồng thủ tục: nêu rõ dự phòng kèm lý do", () => {
    expect(describeDragonSource({ kind: "model" })).toMatch(/mô hình/);
    const fallback = describeDragonSource({ kind: "procedural", reason: "404 Not Found" });
    expect(fallback).toMatch(/dự phòng/);
    expect(fallback).toContain("404 Not Found");
  });

  it("chỉ chuyển tiếp console error/warn của trang", () => {
    expect(formatPageConsole("error", "boom")).toBe("[trang:error] boom");
    expect(formatPageConsole("warning", "hmm")).toBe("[trang:warn] hmm");
    expect(formatPageConsole("log", "noise")).toBeNull();
  });
});

describe("route phục vụ trang chụp", () => {
  const deps = { script: "S", html: "H", readAsset: async (name: string) => Buffer.from(name) };

  it("trả GLB từ đĩa, bundle và html theo đường dẫn", async () => {
    expect((await routeResponse("/models/dragon-khyoocumber.glb", deps)).status).toBe(200);
    expect((await routeResponse("/bundle.js", deps)).body).toBe("S");
    expect((await routeResponse("/index.html", deps)).body).toBe("H");
  });

  it("đọc GLB lỗi thì trả 404 thay vì treo", async () => {
    const failing = { ...deps, readAsset: async () => Promise.reject(new Error("ENOENT")) };
    expect((await routeResponse("/models/dragon-khyoocumber.glb", failing)).status).toBe(404);
  });
});

describe("shotFileName", () => {
  it("không trạm: <cảnh>-t<giây>.jpg", () => {
    expect(shotFileName({ scene: "tien-canh", atSec: 6 })).toBe("tien-canh-t6.jpg");
  });

  it("có trạm: tên gồm trạm để các góc không đè nhau", () => {
    expect(shotFileName({ scene: "tien-canh", atSec: 6, station: "day-bien" })).toBe("tien-canh@day-bien-t6.jpg");
  });
});

const CLIP_SYNTAX = /xianxiaclip:<realm>\[~<realm>\]:<giây>\[:<W>x<H>\]/;

describe("parse lệnh xianxiaclip", () => {
  it("mặc định 25 fps, 1920x1080, supersample 1,5", () => {
    expect(parseXianxiaClipArg("xianxiaclip:tien-canh:5")).toEqual({ realm: "tien-canh", seconds: 5, fps: 25, width: 1920, height: 1080, supersample: 1.5 });
  });

  it("nhận 4K", () => {
    const config = parseXianxiaClipArg("xianxiaclip:tien-canh:5:3840x2160");
    expect([config.width, config.height]).toEqual([3840, 2160]);
  });

  it.each(["xianxiaclip:tien-canh:0", "xianxiaclip:tien-canh:61", "xianxiaclip:tien-canh:2.5", "xianxiaclip:tien-canh:0x10", "xianxiaclip:tien-canh:1e2", "xianxiaclip:la:5", "xianxiaclip:tien-canh:5:1921x1080", "xianxiaclip:tien-canh"])("%s ném lỗi kèm cú pháp đúng", (arg) => {
    expect(() => parseXianxiaClipArg(arg)).toThrow(CLIP_SYNTAX);
  });

  it("chỉ nhận cõi trong FILM_READY_REALMS và lỗi liệt kê đúng tập đó", () => {
    expect(() => parseXianxiaClipArg("xianxiaclip:la:5")).toThrow(`chưa dựng hoặc không có (cõi quay phim được: ${[...FILM_READY_REALMS].join(", ")})`);
  });

  it("nhận Thư các là cõi quay phim được, cả khi chuyển cảnh từ/đến Đáy biển", () => {
    expect(parseXianxiaClipArg("xianxiaclip:thu-cac:5")).toMatchObject({ realm: "thu-cac", seconds: 5 });
    expect(parseXianxiaClipArg("xianxiaclip:day-bien~thu-cac:4")).toMatchObject({ realm: "day-bien", transitionTo: "thu-cac", seconds: 4 });
  });

  it("nhận Biển mây là cõi quay phim được, cả khi chuyển cảnh từ Thư các", () => {
    expect(parseXianxiaClipArg("xianxiaclip:bien-may:5")).toMatchObject({ realm: "bien-may", seconds: 5 });
    expect(parseXianxiaClipArg("xianxiaclip:thu-cac~bien-may:4")).toMatchObject({ realm: "thu-cac", transitionTo: "bien-may", seconds: 4 });
  });

  it("nhận Dung nham là cõi quay phim được, cả khi chuyển cảnh từ Trận pháp", () => {
    expect(parseXianxiaClipArg("xianxiaclip:dung-nham:5")).toMatchObject({ realm: "dung-nham", seconds: 5 });
    expect(parseXianxiaClipArg("xianxiaclip:tran-phap~dung-nham:4")).toMatchObject({ realm: "tran-phap", transitionTo: "dung-nham", seconds: 4 });
  });

  it("nhận Trận pháp là cõi quay phim được, cả khi chuyển cảnh từ Biển mây", () => {
    expect(parseXianxiaClipArg("xianxiaclip:tran-phap:5")).toMatchObject({ realm: "tran-phap", seconds: 5 });
    expect(parseXianxiaClipArg("xianxiaclip:bien-may~tran-phap:4")).toMatchObject({ realm: "bien-may", transitionTo: "tran-phap", seconds: 4 });
  });

  it("nhận <A>~<B>: chuyển cảnh sang cõi B quay phim được, không có thì không có transitionTo", () => {
    expect(parseXianxiaClipArg("xianxiaclip:tien-canh~tien-canh:5")).toEqual({ realm: "tien-canh", transitionTo: "tien-canh", seconds: 5, fps: 25, width: 1920, height: 1080, supersample: 1.5 });
    expect(parseXianxiaClipArg("xianxiaclip:tien-canh~tien-canh:5:3840x2160").width).toBe(3840);
    expect(parseXianxiaClipArg("xianxiaclip:tien-canh:5")).not.toHaveProperty("transitionTo");
  });

  it.each(["xianxiaclip:tien-canh~la:5", "xianxiaclip:tien-canh~:5", "xianxiaclip:tien-canh~tien-canh~tien-canh:5", "xianxiaclip:la~tien-canh:5", "xianxiaclip:~tien-canh:5"])("%s ném lỗi kèm cú pháp đúng", (arg) => {
    expect(() => parseXianxiaClipArg(arg)).toThrow(CLIP_SYNTAX);
  });

  it("số khung = giây x fps", () => {
    expect(clipFrameCount(parseXianxiaClipArg("xianxiaclip:tien-canh:5"))).toBe(125);
  });

  it("hạn mỗi khung 30 giây", () => {
    expect(XIANXIA_FRAME_TIMEOUT_MS).toBe(30_000);
  });
});

describe("posterWebpArgs", () => {
  it("co về 1600x900, libwebp, chất lượng truyền vào", () => {
    const args = posterWebpArgs("a.jpg", "b.webp", 78);
    expect(args.join(" ")).toContain("scale=1600:900");
    expect(args).toContain("libwebp");
    expect(args.join(" ")).toContain("-quality 78");
    expect(args[args.length - 1]).toBe("b.webp");
  });
});

describe("parseXianxiaPosterArg", () => {
  it("xianxiaposter: mọi cõi đã bật trên web", () => {
    expect(parseXianxiaPosterArg("xianxiaposter")).toEqual([...IMPLEMENTED_REALMS]);
  });

  it("xianxiaposter:<cõi>: đúng một cõi", () => {
    expect(parseXianxiaPosterArg("xianxiaposter:tien-canh")).toEqual(["tien-canh"]);
    expect(parseXianxiaPosterArg("xianxiaposter:thu-cac")).toEqual(["thu-cac"]);
  });

  it.each(["xianxiaposter:la", "xianxiaposter:", "xianxiaposter:tien-canh:6"])("%s ném lỗi kèm cú pháp đúng", (arg) => {
    expect(() => parseXianxiaPosterArg(arg)).toThrow(/xianxiaposter\[:<cõi>\]/);
  });
});
