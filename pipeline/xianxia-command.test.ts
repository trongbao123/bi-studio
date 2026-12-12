import { describe, expect, it } from "vitest";
import { xianxiaCommand, xianxiaRun } from "./xianxia-command";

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
