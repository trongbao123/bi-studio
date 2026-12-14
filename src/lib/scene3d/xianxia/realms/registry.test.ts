import { describe, expect, it } from "vitest";
import { FILM_READY_REALMS, IMPLEMENTED_REALMS, type RealmId } from "@/lib/scene3d/xianxia/realm";
import { createRealm, hasRealm } from "@/lib/scene3d/xianxia/realms/registry";

const ALL_REALM_IDS: readonly RealmId[] = ["tien-canh", "day-bien", "thu-cac", "bien-may", "tran-phap", "dung-nham"];

describe("sổ cõi", () => {
  it("dựng đúng cõi đã đăng ký", () => {
    const realm = createRealm("tien-canh", 3);
    expect(realm.id).toBe("tien-canh");
    realm.dispose();
  });

  it("dựng được Đáy biển với đúng mã cõi", () => {
    const realm = createRealm("day-bien", 3);
    expect(realm.id).toBe("day-bien");
    realm.dispose();
  });

  it("dựng được Thư các với đúng mã cõi", () => {
    const realm = createRealm("thu-cac", 3);
    expect(realm.id).toBe("thu-cac");
    realm.dispose();
  });

  it("dựng được Biển mây với đúng mã cõi", () => {
    const realm = createRealm("bien-may", 3);
    expect(realm.id).toBe("bien-may");
    realm.dispose();
  });

  it("dựng được Trận pháp với đúng mã cõi", () => {
    const realm = createRealm("tran-phap", 3);
    expect(realm.id).toBe("tran-phap");
    realm.dispose();
  });

  it("dựng được Dung nham với đúng mã cõi", () => {
    const realm = createRealm("dung-nham", 3);
    expect(realm.id).toBe("dung-nham");
    realm.dispose();
  });

  it("cõi chưa đăng ký thì ném lỗi nêu mã cõi", () => {
    expect(() => createRealm("la" as RealmId, 0)).toThrow("Cõi chưa dựng: la");
  });

  it("tập cõi có factory đúng bằng FILM_READY_REALMS", () => {
    const registered = ALL_REALM_IDS.filter((id) => hasRealm(id));
    expect(new Set(registered)).toEqual(new Set(FILM_READY_REALMS));
  });

  it("cõi bật trên web là tập con của cõi quay phim được", () => {
    for (const id of IMPLEMENTED_REALMS) expect(FILM_READY_REALMS.has(id)).toBe(true);
  });
});
