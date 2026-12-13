import type { RealmId } from "@/lib/scene3d/xianxia/realm";

/** Số khung/giây của phim tu tiên, cùng nhịp với đường dựng Kaggle. */
export const XIANXIA_FPS = 25;

/** Cảnh chụp được: sân khấu rồng trần hoặc một cõi. */
export type XianxiaSceneKey = "stage" | RealmId;

/** Giây tuyệt đối của khung `index`: thời gian là tham số nên khung nào cũng dựng được không cần vẽ tuần tự. */
export function frameTimeSec(index: number, fps: number, startSec = 0): number {
  return startSec + index / fps;
}

/** Giây mà phim chuyển cảnh `<A>~<B>` bắt đầu chuyển sang cõi B (ở khung đầu tiên có t ≥ mốc này). */
export const TRANSITION_AT_SEC = 1.5;

export type TransitionPreroll = { atSec: number; startSec: number; fps: number };

/**
 * Giây của các khung trên lưới `fps` cần vẽ nháp để chụp một khung ở `startSec` có trạng thái chuyến bay y như trong clip:
 * từ khung đầu tiên có t ≥ `atSec` tới trước `startSec`. Clip bắt đầu từ 0 hoặc khung chụp không sau mốc thì không cần.
 */
export function transitionPrerollTimes({ atSec, startSec, fps }: TransitionPreroll): number[] {
  const times: number[] = [];
  for (let index = Math.ceil(atSec * fps); frameTimeSec(index, fps) < startSec; index += 1) times.push(frameTimeSec(index, fps));
  return times;
}
