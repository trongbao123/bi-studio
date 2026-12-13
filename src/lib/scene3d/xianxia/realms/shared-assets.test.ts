import { BoxGeometry, DataTexture, Mesh, MeshBasicMaterial, ShaderMaterial } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { disposeTrees } from "@/lib/scene3d/xianxia/realms/dispose-trees";
import { isShared, markShared, releaseSharedAssets, resetSharedAssetsForTest, retainSharedAssets, sharedAsset, SHARED_ASSET_KEY } from "@/lib/scene3d/xianxia/realms/shared-assets";

afterEach(() => resetSharedAssetsForTest());

describe("sharedAsset", () => {
  it("build chạy đúng 1 lần cho nhiều lần lấy cùng khoá, tài sản được đánh dấu shared", () => {
    const build = vi.fn(() => new BoxGeometry(1, 1, 1));
    const first = sharedAsset("hộp", build);
    const second = sharedAsset("hộp", build);
    expect(build).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
    expect(isShared(first)).toBe(true);
    expect(first.userData[SHARED_ASSET_KEY]).toBe(true);
  });

  it("khoá khác nhau cho tài sản khác nhau", () => {
    expect(sharedAsset("a", () => new BoxGeometry())).not.toBe(sharedAsset("b", () => new BoxGeometry()));
  });

  it("markShared đánh dấu và isShared đọc lại; tài sản chưa đánh dấu hoặc thiếu userData không shared", () => {
    expect(isShared(new BoxGeometry())).toBe(false);
    expect(isShared({})).toBe(false);
    expect(isShared(markShared(new BoxGeometry()))).toBe(true);
  });

  it("releaseSharedAssets dispose đúng 1 lần mỗi tài sản rồi xoá cache; lấy lại thì dựng mới", () => {
    retainSharedAssets();
    const first = sharedAsset("hộp", () => new BoxGeometry());
    const disposeSpy = vi.spyOn(first, "dispose");
    releaseSharedAssets();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    retainSharedAssets();
    const rebuilt = sharedAsset("hộp", () => new BoxGeometry());
    expect(rebuilt).not.toBe(first);
  });

  it("release khi chưa ai giữ ném lỗi và không xả tài sản của bên đang giữ", () => {
    expect(() => releaseSharedAssets()).toThrow("chưa ai giữ");
    retainSharedAssets();
    const asset = sharedAsset("giữ", () => new BoxGeometry());
    const disposeSpy = vi.spyOn(asset, "dispose");
    releaseSharedAssets();
    expect(() => releaseSharedAssets()).toThrow("chưa ai giữ");
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });

  it("resetSharedAssetsForTest xả tài sản dựng ngoài world và đưa số người giữ về 0", () => {
    const asset = sharedAsset("ngoài world", () => new BoxGeometry());
    const disposeSpy = vi.spyOn(asset, "dispose");
    retainSharedAssets();
    resetSharedAssetsForTest();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(() => releaseSharedAssets()).toThrow("chưa ai giữ");
  });
});

describe("disposeTrees bỏ qua tài sản dùng chung", () => {
  it("không dispose geometry, material, texture shared; vẫn dispose đồ riêng đúng 1 lần", () => {
    const geometry = sharedAsset("geo", () => new BoxGeometry());
    const material = sharedAsset("mat", () => new MeshBasicMaterial());
    const texture = sharedAsset("tex", () => new DataTexture(new Uint8Array(4), 1, 1));
    const ownGeometry = new BoxGeometry();
    const ownMaterial = new ShaderMaterial({ uniforms: { uMap: { value: texture } } });
    const root = new Mesh(geometry, material);
    root.add(new Mesh(ownGeometry, ownMaterial));
    const shared = [geometry, material, texture].map((asset) => vi.spyOn(asset, "dispose"));
    const own = [ownGeometry, ownMaterial].map((asset) => vi.spyOn(asset, "dispose"));
    disposeTrees([root]);
    for (const spy of shared) expect(spy).not.toHaveBeenCalled();
    for (const spy of own) expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe("đếm tham chiếu giữa các bên dùng", () => {
  it("hai bên giữ: bên đầu nhả chưa dispose, bên cuối nhả mới dispose đúng 1 lần", () => {
    retainSharedAssets();
    retainSharedAssets();
    const disposeSpy = vi.spyOn(sharedAsset("hộp", () => new BoxGeometry()), "dispose");
    releaseSharedAssets();
    expect(disposeSpy).not.toHaveBeenCalled();
    releaseSharedAssets();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });

  it("tài sản dựng giữa hai lần nhả vẫn sống tới lần nhả cuối", () => {
    retainSharedAssets();
    retainSharedAssets();
    releaseSharedAssets();
    const late = sharedAsset("muộn", () => new BoxGeometry());
    const disposeSpy = vi.spyOn(late, "dispose");
    expect(sharedAsset("muộn", () => new BoxGeometry())).toBe(late);
    releaseSharedAssets();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });
});
