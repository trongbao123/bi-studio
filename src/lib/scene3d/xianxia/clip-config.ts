import type { RealmId } from "@/lib/scene3d/xianxia/realm";

/** Số khung/giây của phim tu tiên, cùng nhịp với đường dựng Kaggle. */
export const XIANXIA_FPS = 25;

/** Cảnh chụp được: sân khấu rồng trần hoặc một cõi. */
export type XianxiaSceneKey = "stage" | RealmId;

/** Giây tuyệt đối của khung `index`: thời gian là tham số nên khung nào cũng dựng được không cần vẽ tuần tự. */
export function frameTimeSec(index: number, fps: number, startSec = 0): number {
  return startSec + index / fps;
}
