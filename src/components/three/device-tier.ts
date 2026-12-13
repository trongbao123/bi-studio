import type { Tier } from "./tier";

/**
 * Bộ nhớ tier theo thiết bị: đo một lần cho mỗi trạng thái giảm chuyển động, đổi trạng thái thì đo lại.
 *
 * @param measure Đo tier thật (cần canvas thăm dò WebGL nên đắt); nhận trạng thái giảm chuyển động hiện tại.
 */
export function createDeviceTierMemo(measure: (reducedMotion: boolean) => Tier): (reducedMotion: boolean) => Tier {
  let measuredFor: boolean | null = null;
  let measured: Tier = "poster";
  return (reducedMotion) => {
    if (measuredFor !== reducedMotion) {
      measured = measure(reducedMotion);
      measuredFor = reducedMotion;
    }
    return measured;
  };
}
