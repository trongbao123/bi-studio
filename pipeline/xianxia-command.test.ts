import { describe, expect, it, vi } from "vitest";
vi.mock("./xianxia-clip", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./xianxia-clip")>()),
  runXianxiaClip: vi.fn(async () => ({ frames: 125, renderer: "gpu", totalMs: 1 })),
  runXianxiaPoster: vi.fn(async () => ["public/realms/tien-canh.webp"]),
}));

import { runXianxiaPoster } from "./xianxia-clip";
import { parseShotStation, xianxiaCommand, xianxiaRun } from "./xianxia-command";

describe("lệnh xianxia", () => {
  it("arg không phải lệnh xianxia trả null", () => {
    expect(xianxiaCommand("seo:1")).toBeNull();
  });

  it("xianxiashot sai cõi reject vì lỗi cú pháp, không chạy Chrome", async () => {
    await expect(xianxiaCommand("xianxiashot:la:6")).rejects.toThrow(/xianxiashot:<scene>\[~<realm>\]:<giây>/);
  });

  it("xianxiaclip và xianxiaposter là lệnh đã hỗ trợ (không trả null)", async () => {
    expect(xianxiaCommand("xianxiaclip:tien-canh:5")).not.toBeNull();
    await expect(xianxiaRun("xianxiaposter")).resolves.toBeDefined();
  });

  it("xianxiaposter:<cõi> chạy runXianxiaPoster đúng cõi", async () => {
    await xianxiaRun("xianxiaposter:tien-canh");
    expect(runXianxiaPoster).toHaveBeenLastCalledWith(expect.objectContaining({ realms: ["tien-canh"] }));
  });

  it("xianxiaposter:<cõi lạ> reject vì lỗi cú pháp", async () => {
    await expect(xianxiaCommand("xianxiaposter:la")).rejects.toThrow(/xianxiaposter\[:<cõi>\]/);
  });

  it("xianxiaclip cõi chưa dựng reject vì lỗi cú pháp", async () => {
    await expect(xianxiaCommand("xianxiaclip:tran-phap:5")).rejects.toThrow(/xianxiaclip:<realm>\[~<realm>\]:<giây>/);
  });

  it("lệnh lạ bắt đầu bằng xianxia reject", async () => {
    await expect(xianxiaRun("xianxiafoo")).rejects.toThrow(/chưa hỗ trợ/);
  });
});

describe("parseShotStation", () => {
  it("bỏ trống thì không chọn trạm", () => {
    expect(parseShotStation(undefined)).toBeUndefined();
  });

  it("trạm hợp lệ được giữ nguyên", () => {
    expect(parseShotStation("day-bien")).toBe("day-bien");
  });

  it("trạm lạ báo lỗi kèm danh sách hợp lệ", () => {
    expect(() => parseShotStation("la")).toThrow(/XIANXIA_STATION.*"la".*day-bien/);
  });

  it("lệnh chụp với trạm lạ reject trước khi mở Chrome", async () => {
    process.env.XIANXIA_STATION = "la";
    try {
      await expect(xianxiaCommand("xianxiashot:tien-canh:6")).rejects.toThrow(/XIANXIA_STATION/);
    } finally {
      delete process.env.XIANXIA_STATION;
    }
  });
});
