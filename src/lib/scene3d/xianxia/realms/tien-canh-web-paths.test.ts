import { Box3, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { flightPoint, type FlightPath } from "@/lib/scene3d/xianxia/flight-path";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { createTienCanhRealm } from "@/lib/scene3d/xianxia/realms/tien-canh";
import { TIEN_CANH_DRAGON_PATH, TIEN_CANH_PHOENIX_PATH } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

const SEED = 5;
const VIEWPORT = { width: 1920, height: 1080 };
/** Cột nội dung ở 1920×1080: từ mép thanh bên phải sang, bắt đầu dưới phần tiêu đề trang. */
const CONTENT_LEFT_PX = 232;
const CONTENT_TOP_PX = 200;
const TOP_BAR_PX = 56;
const SAMPLE_STEP_SEC = 0.25;
const SAMPLE_COUNT = 480;
const MIN_SAMPLES_OUTSIDE_CONTENT = 0.7;
const MIN_SAMPLES_IN_FREE_BAND = 0.5;
const PAGODA_CLEARANCE = 4;

/** Các trạm mà route web dùng (dung-nham không có route). */
const WEB_STATIONS: readonly RealmId[] = ["tien-canh", "day-bien", "thu-cac", "bien-may", "tran-phap"];

const toNdcX = (px: number): number => (px / VIEWPORT.width) * 2 - 1;
const toNdcY = (px: number): number => 1 - (px / VIEWPORT.height) * 2;
const CONTENT_RECT = { minX: toNdcX(CONTENT_LEFT_PX), maxY: toNdcY(CONTENT_TOP_PX) };
const FREE_BAND = { minX: CONTENT_RECT.minX, minY: CONTENT_RECT.maxY, maxY: toNdcY(TOP_BAR_PX) };

function cameraAt(station: CameraStation): PerspectiveCamera {
  const camera = new PerspectiveCamera(station.fov, VIEWPORT.width / VIEWPORT.height, 0.1, 2000);
  camera.position.set(...station.position);
  camera.lookAt(...station.target);
  camera.updateMatrixWorld(true);
  return camera;
}

type Share = { outsideContent: number; inFreeBand: number; insidePagoda: number };

function shareOf(path: FlightPath, camera: PerspectiveCamera, pagoda: Box3): Share {
  let outsideContent = 0;
  let inFreeBand = 0;
  let insidePagoda = 0;
  for (let index = 0; index < SAMPLE_COUNT; index += 1) {
    const point = new Vector3(...flightPoint(path, index * SAMPLE_STEP_SEC));
    if (pagoda.containsPoint(point)) insidePagoda += 1;
    const ndc = point.clone().project(camera);
    const onScreen = ndc.z < 1 && Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1;
    const insideContent = onScreen && ndc.x >= CONTENT_RECT.minX && ndc.y <= CONTENT_RECT.maxY;
    if (!insideContent) outsideContent += 1;
    if (onScreen && ndc.x >= FREE_BAND.minX && ndc.y > FREE_BAND.minY && ndc.y < FREE_BAND.maxY) inFreeBand += 1;
  }
  return { outsideContent: outsideContent / SAMPLE_COUNT, inFreeBand: inFreeBand / SAMPLE_COUNT, insidePagoda };
}

describe("đường bay bố cục web: rồng và phượng bay ngoài cột nội dung", () => {
  const realm = createTienCanhRealm({ seed: SEED });
  const pagoda = new Box3().setFromObject(realm.scene.getObjectByName("pagoda")!).expandByScalar(PAGODA_CLEARANCE);

  it.each(WEB_STATIONS)("trạm %s: đầu rồng và phượng từ 70 phần trăm thời gian ở ngoài cột nội dung, từ 50 phần trăm nằm trong dải trống trên cùng", (station) => {
    const camera = cameraAt(realm.stationFor(station));
    const { dragon, phoenix } = realm.actorPathsFor(station, "web");
    for (const path of [dragon, phoenix]) {
      const share = shareOf(path, camera, pagoda);
      expect(share.outsideContent).toBeGreaterThanOrEqual(MIN_SAMPLES_OUTSIDE_CONTENT);
      expect(share.inFreeBand).toBeGreaterThanOrEqual(MIN_SAMPLES_IN_FREE_BAND);
      expect(share.insidePagoda).toBe(0);
    }
  });

  it("rồng và phượng bay ngược chiều nhau ở mọi trạm web", () => {
    for (const station of WEB_STATIONS) {
      const { dragon, phoenix } = realm.actorPathsFor(station, "web");
      expect(Math.sign(dragon.speed)).not.toBe(Math.sign(phoenix.speed));
    }
  });
});

describe("bố cục phim giữ nguyên đường bay điện ảnh", () => {
  it.each(WEB_STATIONS)("trạm %s: film trả đường gốc (chỉ lệch seed theo cõi)", (station) => {
    const { dragon, phoenix } = createTienCanhRealm({ seed: SEED }).actorPathsFor(station, "film");
    expect(dragon).toEqual({ ...TIEN_CANH_DRAGON_PATH, seed: TIEN_CANH_DRAGON_PATH.seed + SEED });
    expect(phoenix).toEqual({ ...TIEN_CANH_PHOENIX_PATH, seed: TIEN_CANH_PHOENIX_PATH.seed + SEED });
  });
});
