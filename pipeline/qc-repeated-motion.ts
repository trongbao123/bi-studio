/** 4 mẫu/giây trên lưới độ sáng 16×12 cho phép so hai đoạn chuyển động đã nén trong cùng lượt giải mã QC. */
const SAMPLE_FPS = 4;
const PIXELS = 16 * 12;
const MATCH_LUMA_DELTA = 2;
const MOTION_LUMA_DELTA = 4;
const MIN_MATCH_SECONDS = 2;
const MAX_LOOP_SECONDS = 8;
export const MOTION_SAMPLE_FILTER = `fps=${SAMPLE_FPS},scale=16:12:flags=area,format=gray`;

type Interval = { at: number; until: number };

function lumaDelta(frames: Buffer, first: number, second: number): number {
  let difference = 0;
  for (let pixel = 0; pixel < PIXELS; pixel++) {
    difference += Math.abs(frames[first * PIXELS + pixel] - frames[second * PIXELS + pixel]);
  }
  return difference / PIXELS;
}

/** Chỉ đánh dấu phần phát lại, khi hai chuỗi hình giống nhau suốt ít nhất một chu kỳ và có chuyển động rõ. */
export function repeatedMotionIntervals(frames: Buffer): Interval[] {
  const frameCount = Math.floor(frames.length / PIXELS);
  const moving = Array.from({ length: frameCount }, (_, i) => i > 0 && lumaDelta(frames, i, i - 1) >= MOTION_LUMA_DELTA);
  const repeats: Interval[] = [];
  for (let period = SAMPLE_FPS; period <= MAX_LOOP_SECONDS * SAMPLE_FPS && period * 2 <= frameCount; period++) {
    let start = period;
    let motionCount = 0;
    for (let frame = period; frame <= frameCount; frame++) {
      if (frame < frameCount && lumaDelta(frames, frame, frame - period) <= MATCH_LUMA_DELTA) {
        if (moving[frame] && frame > start) motionCount++;
        continue;
      }
      const length = frame - start;
      if (length >= Math.max(period, MIN_MATCH_SECONDS * SAMPLE_FPS) && motionCount >= Math.max(3, length / 4)) {
        repeats.push({ at: start / SAMPLE_FPS, until: frame / SAMPLE_FPS });
      }
      start = frame + 1;
      motionCount = 0;
    }
  }
  const intervals: Interval[] = [];
  for (const repeat of repeats.sort((a, b) => a.at - b.at)) {
    const last = intervals.at(-1);
    if (last && repeat.at <= last.until) last.until = Math.max(last.until, repeat.until);
    else intervals.push(repeat);
  }
  return intervals;
}
