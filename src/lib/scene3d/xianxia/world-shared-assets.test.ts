import { BoxGeometry, Scene, type WebGLRenderer } from "three";
import { describe, expect, it, vi } from "vitest";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import type { Realm, RealmFactory } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { sharedAsset } from "@/lib/scene3d/xianxia/realms/shared-assets";
import { TIEN_CANH_LOOK } from "@/lib/scene3d/xianxia/realms/tien-canh-look";
import { TIEN_CANH_STATIONS } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";
import { createXianxiaWorld } from "@/lib/scene3d/xianxia/world";

const SIZE = { width: 640, height: 360 };
const DIRECT = { ...FILM_QUALITY, postFx: false };
const PATH = { center: [0, 17, -18], radius: [32, 8, 11], speed: 6, seed: 7 } as const;

const fakeRealmFactory: RealmFactory = (id) =>
  ({
    id,
    scene: new Scene(),
    look: TIEN_CANH_LOOK,
    stationFor: (requested: RealmId) => structuredClone(TIEN_CANH_STATIONS[requested]),
    actorPathsFor: () => ({ dragon: { ...PATH, center: [...PATH.center], radius: [...PATH.radius] }, phoenix: { ...PATH, center: [...PATH.center], radius: [...PATH.radius] } }),
    update: () => {},
    setQuality: () => {},
    dispose: () => {},
  }) as Realm;

const fakeRenderer = (): WebGLRenderer =>
  ({ render: () => {}, getPixelRatio: () => 1, getRenderTarget: () => null, setRenderTarget: () => {}, compileAsync: () => Promise.resolve(), setClearColor: () => {}, toneMapping: 0, toneMappingExposure: 1 }) as unknown as WebGLRenderer;

async function startWorld() {
  const world = createXianxiaWorld({ renderer: fakeRenderer(), size: SIZE, quality: DIRECT, realmFactory: fakeRealmFactory, resolveRealm: (id) => id, onError: () => {} });
  await world.setRealm({ realm: "tien-canh", still: false });
  return world;
}

describe("tài sản dùng chung giữa các world", () => {
  it("world A dispose khi world B còn sống thì không dispose tài sản; B dispose thì dispose đúng 1 lần", async () => {
    const worldA = await startWorld();
    const worldB = await startWorld();
    const disposeSpy = vi.spyOn(sharedAsset("world-test", () => new BoxGeometry()), "dispose");
    worldA.dispose();
    expect(disposeSpy).not.toHaveBeenCalled();
    worldB.dispose();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });

  it("dispose một world hai lần chỉ nhả một lần", async () => {
    const worldA = await startWorld();
    const worldB = await startWorld();
    const disposeSpy = vi.spyOn(sharedAsset("world-twice", () => new BoxGeometry()), "dispose");
    worldA.dispose();
    worldA.dispose();
    expect(disposeSpy).not.toHaveBeenCalled();
    worldB.dispose();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });
});
