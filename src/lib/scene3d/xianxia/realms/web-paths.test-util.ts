import { PerspectiveCamera, Vector3, type Box3 } from "three";
import { flightPoint, type FlightPath } from "@/lib/scene3d/xianxia/flight-path";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";

export const MIN_SAMPLES_OUTSIDE_CONTENT = 0.7;
export const MIN_SAMPLES_IN_FREE_BAND = 0.5;

const SAMPLE_STEP_SEC = 0.25;
const SAMPLE_COUNT = 480;
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 2000;

const LANDSCAPE = { width: 1920, height: 1080 };
/** Cột nội dung ở 1920×1080: từ mép thanh bên phải sang, bắt đầu dưới phần tiêu đề trang. */
const CONTENT_LEFT_PX = 232;
const CONTENT_TOP_PX = 200;
const TOP_BAR_PX = 56;

const PORTRAIT = { width: 390, height: 844 };
const PORTRAIT_TOP_BAR_PX = 56;
/** Tiêu đề "Hôm nay" + dòng ngày chiếm góc trái dưới thanh trên; thẻ nội dung đầu tiên bắt đầu ở 160px. */
const PORTRAIT_HEADER_RIGHT_PX = 170;
const PORTRAIT_HEADER_BOTTOM_PX = 140;
const PORTRAIT_CARDS_TOP_PX = 160;
const PORTRAIT_GUTTER_PX = 16;

type Viewport = { width: number; height: number };

const toNdcX = (px: number, viewport: Viewport): number => (px / viewport.width) * 2 - 1;
const toNdcY = (px: number, viewport: Viewport): number => 1 - (px / viewport.height) * 2;

const LANDSCAPE_CONTENT = { minX: toNdcX(CONTENT_LEFT_PX, LANDSCAPE), maxY: toNdcY(CONTENT_TOP_PX, LANDSCAPE) };
const LANDSCAPE_FREE_BAND = { minX: LANDSCAPE_CONTENT.minX, minY: LANDSCAPE_CONTENT.maxY, maxY: toNdcY(TOP_BAR_PX, LANDSCAPE) };

function cameraAt(station: CameraStation, viewport: Viewport): PerspectiveCamera {
  const camera = new PerspectiveCamera(station.fov, viewport.width / viewport.height, CAMERA_NEAR, CAMERA_FAR);
  camera.position.set(...station.position);
  camera.lookAt(...station.target);
  camera.updateMatrixWorld(true);
  return camera;
}

const isOnScreen = (ndc: Vector3): boolean => ndc.z < 1 && Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1;

function coversPortraitText(ndc: Vector3): boolean {
  const inHeader =
    ndc.x <= toNdcX(PORTRAIT_HEADER_RIGHT_PX, PORTRAIT) && ndc.y <= toNdcY(PORTRAIT_TOP_BAR_PX, PORTRAIT) && ndc.y >= toNdcY(PORTRAIT_HEADER_BOTTOM_PX, PORTRAIT);
  const inCards = ndc.x >= toNdcX(PORTRAIT_GUTTER_PX, PORTRAIT) && ndc.y <= toNdcY(PORTRAIT_CARDS_TOP_PX, PORTRAIT);
  return inHeader || inCards;
}

/** Tỉ lệ mẫu đầu nhân vật nằm ngoài cột nội dung, trong dải trống trên cùng (màn ngang 1920×1080) và số mẫu xuyên vật cản. */
export function landscapeShare(path: FlightPath, station: CameraStation, obstacle: Box3): { outsideContent: number; inFreeBand: number; insideObstacle: number } {
  const camera = cameraAt(station, LANDSCAPE);
  let outsideContent = 0;
  let inFreeBand = 0;
  let insideObstacle = 0;
  for (let index = 0; index < SAMPLE_COUNT; index += 1) {
    const point = new Vector3(...flightPoint(path, index * SAMPLE_STEP_SEC));
    if (obstacle.containsPoint(point)) insideObstacle += 1;
    const ndc = point.clone().project(camera);
    const onScreen = isOnScreen(ndc);
    const insideContent = onScreen && ndc.x >= LANDSCAPE_CONTENT.minX && ndc.y <= LANDSCAPE_CONTENT.maxY;
    if (!insideContent) outsideContent += 1;
    const inBand = ndc.x >= LANDSCAPE_FREE_BAND.minX && ndc.y > LANDSCAPE_FREE_BAND.minY && ndc.y < LANDSCAPE_FREE_BAND.maxY;
    if (onScreen && inBand) inFreeBand += 1;
  }
  return { outsideContent: outsideContent / SAMPLE_COUNT, inFreeBand: inFreeBand / SAMPLE_COUNT, insideObstacle };
}

/** Tỉ lệ mẫu đầu nhân vật không che tiêu đề/thẻ (màn dọc 390×844) và số mẫu xuyên vật cản. */
export function portraitShare(path: FlightPath, station: CameraStation, obstacle: Box3): { clear: number; insideObstacle: number } {
  const camera = cameraAt(station, PORTRAIT);
  let clear = 0;
  let insideObstacle = 0;
  for (let index = 0; index < SAMPLE_COUNT; index += 1) {
    const point = new Vector3(...flightPoint(path, index * SAMPLE_STEP_SEC));
    if (obstacle.containsPoint(point)) insideObstacle += 1;
    const ndc = point.clone().project(camera);
    if (!isOnScreen(ndc) || !coversPortraitText(ndc)) clear += 1;
  }
  return { clear: clear / SAMPLE_COUNT, insideObstacle };
}
