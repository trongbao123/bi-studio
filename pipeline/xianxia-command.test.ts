import { describe, expect, it } from "vitest";
import { parseShotStation, xianxiaCommand, xianxiaRun } from "./xianxia-command";

describe("lệnh xianxia", () => {
  it("arg không phải lệnh xianxia trả null", () => {
    expect(xianxiaCommand("seo:1")).toBeNull();
  });

  it("xianxiashot sai cõi reject vì lỗi cú pháp, không chạy Chrome", async () => {
    await expect(xianxiaCommand("xianxiashot:la:6")).rejects.toThrow(/xianxiashot:<scene>:<giây>/);
  });

  it("lệnh chưa làm ở Task 5 reject với 'chưa hỗ trợ'", async () => {
    await expect(xianxiaRun("xianxiaclip:tien-canh:5")).rejects.toThrow(/chưa hỗ trợ/);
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
