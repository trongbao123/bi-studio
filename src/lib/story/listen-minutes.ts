import { LISTEN_MINUTES_STEP } from "./constants/listen-speed.constant";

/**
 * Số phút nghe ước tính, làm tròn theo bước.
 * @param words - số từ
 * @param wordsPerMinute - tốc độ nghe
 * @returns số phút
 */
export function listenMinutes(words: number, wordsPerMinute: number): number {
  const minutes = words / wordsPerMinute;
  const steps = Math.round(minutes / LISTEN_MINUTES_STEP);

  return steps * LISTEN_MINUTES_STEP;
}
