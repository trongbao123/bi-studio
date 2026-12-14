import { describe, expect, it } from "vitest";
import {
  FILM_READY_REALMS,
  IMPLEMENTED_REALMS,
  realmForPath,
  requireFilmReadyRealm,
  resolveFilmWorldRequest,
  resolveImplementedRealm,
  type RealmId,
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
    expect(resolveImplementedRealm("la" as RealmId)).toBe("tien-canh");
  });

  it("cõi đã làm giữ nguyên", () => {
    expect(resolveImplementedRealm("tien-canh")).toBe("tien-canh");
    expect(resolveImplementedRealm("day-bien")).toBe("day-bien");
    expect(resolveImplementedRealm("thu-cac")).toBe("thu-cac");
    expect(resolveImplementedRealm("bien-may")).toBe("bien-may");
    expect(resolveImplementedRealm("tran-phap")).toBe("tran-phap");
    expect(resolveImplementedRealm("dung-nham")).toBe("dung-nham");
    expect(IMPLEMENTED_REALMS.has("tran-phap")).toBe(true);
    expect(IMPLEMENTED_REALMS.has("dung-nham")).toBe(true);
    expect(IMPLEMENTED_REALMS.has("bien-may")).toBe(true);
    expect(IMPLEMENTED_REALMS.has("thu-cac")).toBe(true);
    expect(IMPLEMENTED_REALMS.has("tien-canh")).toBe(true);
    expect(IMPLEMENTED_REALMS.has("day-bien")).toBe(true);
  });
});

describe("requireFilmReadyRealm", () => {
  it("cõi quay phim được giữ nguyên", () => {
    for (const realm of FILM_READY_REALMS) expect(requireFilmReadyRealm(realm)).toBe(realm);
  });

  it("cõi chưa đăng ký ném lỗi nêu mã cõi và danh sách cõi quay phim được, không rơi về Tiên cảnh", () => {
    expect(() => requireFilmReadyRealm("la" as RealmId)).toThrow(`Cõi "la" chưa quay phim được (cõi quay phim được: ${[...FILM_READY_REALMS].join(", ")})`);
  });
});

describe("resolveFilmWorldRequest", () => {
  it("cõi quay phim được: cõi theo scene, trạm theo station (mặc định chính scene)", () => {
    expect(resolveFilmWorldRequest("tien-canh")).toEqual({ realmId: "tien-canh", choice: { realm: "tien-canh", still: false } });
    expect(resolveFilmWorldRequest("tien-canh", "day-bien")).toEqual({ realmId: "tien-canh", choice: { realm: "day-bien", still: false } });
  });

  it("scene chưa quay phim được thì ném lỗi dù station hợp lệ", () => {
    expect(() => resolveFilmWorldRequest("la" as RealmId, "tien-canh")).toThrow("chưa quay phim được");
  });
});
