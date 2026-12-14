import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { series } from "@/db/schema";

/** Chủ kênh tự duyệt và tự đẩy video lên YouTube (chốt 14/12/2026) — không series nào được tự đăng mặc định. */
describe("tự đăng YouTube tắt mặc định", () => {
  it("cột auto_publish mặc định false", () => {
    expect(series.autoPublish.default).toBe(false);
  });

  it("script tạo bộ mới không bật tự đăng", () => {
    const source = readFileSync("pipeline/new-series.ts", "utf8");
    expect(source).not.toMatch(/autoPublish:\s*true/);
  });
});
