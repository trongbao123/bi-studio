import { describe, expect, it } from "vitest";
import { DEFAULT_PUBLISH_POLICY, normalizePublishPolicies, publishPolicy } from "./publish-policy";

describe("publishPolicy", () => {
  it("không có DATABASE_URL (test/CI không nối DB) → hybrid cho mọi kênh", async () => {
    expect(await publishPolicy("lich-su")).toBe(DEFAULT_PUBLISH_POLICY);
    expect(await publishPolicy("chuyen-doi")).toBe("hybrid");
  });

  it("bóng đá luôn chờ chủ kênh duyệt", async () => {
    expect(await publishPolicy("bong-da")).toBe("approve");
  });
});

describe("normalizePublishPolicies", () => {
  it("không phải object → rỗng (publishPolicy sẽ rơi về hybrid)", () => {
    expect(normalizePublishPolicies(null)).toEqual({});
    expect(normalizePublishPolicies("hybrid")).toEqual({});
  });

  it("giữ đúng kênh hợp lệ với giá trị hợp lệ", () => {
    expect(normalizePublishPolicies({ "lich-su": "auto", "chuyen-doi": "approve" })).toEqual({ "lich-su": "auto", "chuyen-doi": "approve" });
  });

  it("bỏ kênh lạ và giá trị chính sách lạ, giữ phần còn lại", () => {
    expect(normalizePublishPolicies({ "lich-su": "turbo", "main": "auto", "chuyen-doi": "hybrid" })).toEqual({ "chuyen-doi": "hybrid" });
  });
});
