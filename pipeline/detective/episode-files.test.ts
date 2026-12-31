import { describe, expect, it } from "vitest";
import { episodeKey, episodeTag } from "./episode-files";

describe("episodeKey", () => {
  it("sửa một chữ thì khoá đổi, chỉ khác kiểu xuống dòng thì giữ", () => {
    const key = episodeKey("# 1. MỞ ĐẦU\nMột câu.");

    expect(key).toMatch(/^[0-9a-f]{10}$/);
    expect(episodeKey("# 1. MỞ ĐẦU\r\nMột câu.")).toBe(key);
    expect(episodeKey("# 1. MỞ ĐẦU\nMột câu khác.")).not.toBe(key);
  });
});

describe("episodeTag", () => {
  it("nhận mã video và tên chạy thử", () => {
    expect(episodeTag("10110")).toBe("video-10110");
    expect(episodeTag("thu-wallace")).toBe("thu-wallace");
  });

  it.each(["", "0", "12a", "thu-", "thu-../x", "thu-A", "video-1", "1 2"])("từ chối %j", (id) => {
    expect(() => episodeTag(id)).toThrow("Mã video");
  });
});
