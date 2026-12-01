import { describe, expect, it } from "vitest";
import { codexNeedsRefresh } from "./images";

describe("codexNeedsRefresh — chỉ một lượt làm mới token khi sắp hết hạn", () => {
  const now = Date.parse("2026-12-01T10:00:00Z");
  it("token mới làm mới 10 phút trước → không cần (vẽ song song bình thường)", () => {
    expect(codexNeedsRefresh(JSON.stringify({ last_refresh: "2026-12-01T09:50:00Z" }), now)).toBe(false);
  });
  it("quá 40 phút, thiếu last_refresh hoặc JSON hỏng → cần làm mới (chạy độc quyền)", () => {
    expect(codexNeedsRefresh(JSON.stringify({ last_refresh: "2026-12-01T09:00:00Z" }), now)).toBe(true);
    expect(codexNeedsRefresh(JSON.stringify({}), now)).toBe(true);
    expect(codexNeedsRefresh("không phải json", now)).toBe(true);
    expect(codexNeedsRefresh(undefined, now)).toBe(true);
  });
});
