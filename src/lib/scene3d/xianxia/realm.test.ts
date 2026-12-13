import { describe, expect, it } from "vitest";
import {
  IMPLEMENTED_REALMS,
  realmForPath,
  resolveImplementedRealm,
} from "@/lib/scene3d/xianxia/realm";

describe("realmForPath", () => {
  it.each([
    ["/", "tien-canh", false],
    ["/videos", "day-bien", false],
    ["/videos/42", "day-bien", true],
    ["/series", "thu-cac", false],
    ["/series/1", "thu-cac", false],
    ["/chapters/10108", "thu-cac", false],
    ["/lich-su", "thu-cac", false],
    ["/studio/analytics", "bien-may", false],
    ["/studio", "tran-phap", false],
    ["/studio/crew", "tran-phap", false],
    ["/settings", "tran-phap", false],
    ["/usage", "tran-phap", false],
    ["/trends", "tran-phap", false],
    ["/login", "tien-canh", false],
    ["/about", "tien-canh", false],
    ["/privacy", "tien-canh", false],
    ["/videos/", "day-bien", false],
    ["/route-la-hoac", "tran-phap", false],
    ["/videos-old", "tran-phap", false],
    ["/series-archive", "tran-phap", false],
  ])("%s -> %s (still=%s)", (pathname, realm, still) => {
    expect(realmForPath(pathname)).toEqual({ realm, still });
  });
});

describe("realmForPath: route lạ", () => {
  it("mỗi lần trả một bản sao, sửa kết quả không làm hỏng lần sau", () => {
    const first = realmForPath("/route-la-hoac");
    first.realm = "bien-may";
    first.still = true;
    expect(realmForPath("/route-la-hoac")).toEqual({ realm: "tran-phap", still: false });
  });
});

describe("resolveImplementedRealm", () => {
  it("cõi chưa làm quay về tiên cảnh", () => {
    expect(resolveImplementedRealm("day-bien")).toBe("tien-canh");
  });

  it("cõi đã làm giữ nguyên", () => {
    expect(resolveImplementedRealm("tien-canh")).toBe("tien-canh");
    expect(IMPLEMENTED_REALMS.has("tien-canh")).toBe(true);
  });
});
