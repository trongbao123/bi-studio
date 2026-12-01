import { describe, expect, it, vi } from "vitest";
import { buildTimeline, fadesToNext, FADE, FPS, GROUP_SIZE, MOTIONS, planLongShots, QUICK_CUT, type ShotFrame } from "./render-timeline";

const ffmpegCalls: string[][] = [];
vi.mock("./ffmpeg", async (importOriginal) => ({ ...(await importOriginal<typeof import("./ffmpeg")>()), ffmpeg: async (args: string[]) => void ffmpegCalls.push(args) }));

const FRAMES: ShotFrame[] = [
  { x: 0, y: 0, w: 1 },
  { x: 0.12, y: 0.04, w: 0.76 },
  { x: 0.22, y: 0.05, w: 0.56 },
  { x: 0.24, y: 0.06, w: 0.76 },
];

/** n cảnh, mỗi cảnh `length` giây, không hành động. */
const scenesOf = (n: number, length: number) => Array.from({ length: n }, (_, i) => ({ start: i * length, end: (i + 1) * length }));
const planOf = (n: number, length: number, o: { shotSeconds?: number; frames?: ShotFrame[] } = {}) =>
  planLongShots({ scenes: scenesOf(n, length), actions: Array(n).fill(false), ...o });

describe("planLongShots", () => {
  it("tách mỗi ảnh theo shotSeconds, chia đều thời lượng", () => {
    const shots = planOf(2, 30, { shotSeconds: 8 });
    expect(shots.map((s) => s.image)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
    expect(shots[0].seconds).toBeCloseTo(7.5);
  });

  it("cảnh hành động cắt mỗi 5 giây", () => {
    const shots = planLongShots({ scenes: [{ start: 0, end: 20 }], actions: [true] });
    expect(shots).toHaveLength(4);
  });

  it("máy quay xoay theo (ảnh×2 + k) mod 6", () => {
    const shots = planOf(3, 20, { shotSeconds: 10 });
    expect(shots.map((s) => s.motion)).toEqual(shots.map((s) => MOTIONS[(s.image * 2 + s.k) % MOTIONS.length]));
    expect(shots[0].motion).toBe("in");
    expect(shots[1].motion).toBe("left");
  });

  it("khung máy ảo: shot đầu toàn cảnh, shot sau xoay vòng và chuyển nhanh", () => {
    const shots = planOf(1, 40, { shotSeconds: 8, frames: FRAMES });
    expect(shots[0].frame).toEqual(FRAMES[0]);
    expect(shots[1].frame).toEqual(FRAMES[1]);
    expect(shots[3].frame).toEqual(FRAMES[3]);
    expect(shots[4].frame).toEqual(FRAMES[1]);
    expect(shots.map((s) => s.fade)).toEqual([FADE, QUICK_CUT, QUICK_CUT, QUICK_CUT, QUICK_CUT]);
  });
});

describe("buildTimeline", () => {
  it("khung bắt đầu cộng dồn, phủ kín đúng totalFrames", () => {
    const tl = buildTimeline(planOf(5, 16, { shotSeconds: 8, frames: FRAMES }));
    expect(tl.totalFrames).toBe(5 * 16 * FPS);
    expect(tl.shots[0].startFrame).toBe(0);
    expect(tl.shots.map((s) => s.startFrame)).toEqual([...tl.shots.map((s) => s.startFrame)].sort((a, b) => a - b));
    const last = tl.shots.at(-1)!;
    expect(last.startFrame + last.frames).toBe(tl.totalFrames);
  });

  it("fadeIn = 0 ở đầu video và ở ranh nhóm 12; có ở các chỗ khác", () => {
    const tl = buildTimeline(planOf(40, 10));
    expect(tl.shots).toHaveLength(40);
    for (const j of [0, GROUP_SIZE, 2 * GROUP_SIZE, 3 * GROUP_SIZE]) expect(tl.shots[j].fadeInFrames).toBe(0);
    for (const j of [1, 5, 11, 13, 23, 25, 39]) expect(tl.shots[j].fadeInFrames).toBe(Math.round(FADE * FPS));
  });

  it("cảnh trước ranh nhóm không kéo dài đuôi, cảnh trước chỗ crossfade có đuôi", () => {
    const tl = buildTimeline(planOf(14, 10));
    expect(tl.shots[11].frames).toBe(10 * FPS);
    expect(tl.shots[10].frames).toBe(10 * FPS + tl.shots[11].fadeInFrames);
    expect(fadesToNext(11, 14)).toBe(false);
    expect(fadesToNext(13, 14)).toBe(false);
  });

  it("khớp crossfadeGroup thật: mốc xfade ffmpeg ghi trong đồ thị = mốc bắt đầu cảnh sau (sai ≤ 1 khung), độ mờ = fadeIn", async () => {
    const { crossfadeGroup } = await import("./render");
    const plan = planOf(30, 7.3, { shotSeconds: 5, frames: FRAMES });
    const tl = buildTimeline(plan);
    for (let g = 0; g * GROUP_SIZE < plan.length; g++) {
      const first = g * GROUP_SIZE;
      const group = plan.slice(first, first + GROUP_SIZE);
      if (group.length < 2) continue;
      ffmpegCalls.length = 0;
      // Clip của cảnh j dài danh nghĩa + đuôi sang cảnh j+1 (đúng như buildVideo truyền vào).
      await crossfadeGroup(group.map((sh, i) => ({ file: `c${i}.mp4`, seconds: sh.seconds + (group[i + 1]?.fade ?? 0), fade: sh.fade, fx: sh.fx })), "out.mp4");
      const graph = ffmpegCalls[0][ffmpegCalls[0].indexOf("-filter_complex") + 1];
      const steps = [...graph.matchAll(/xfade=transition=fade:duration=([\d.]+):offset=([\d.]+)/g)].map((m) => ({ duration: Number(m[1]), offset: Number(m[2]) }));
      expect(steps).toHaveLength(group.length - 1);
      steps.forEach((step, i) => {
        const shot = tl.shots[first + i + 1];
        expect(Math.abs(step.offset * FPS - (shot.startFrame - tl.shots[first].startFrame))).toBeLessThanOrEqual(1);
        expect(shot.fadeInFrames).toBe(Math.round(step.duration * FPS));
      });
    }
  });

  it("713 cảnh lẻ giây: tổng khung không trôi so với tổng giây", () => {
    const plan = planLongShots({ scenes: scenesOf(120, 45.37), actions: Array(120).fill(false), shotSeconds: 8, frames: FRAMES });
    const tl = buildTimeline(plan);
    const seconds = plan.reduce((n, s) => n + s.seconds, 0);
    expect(tl.totalFrames).toBe(Math.round(seconds * FPS));
    const last = tl.shots.at(-1)!;
    expect(last.startFrame + last.frames).toBe(tl.totalFrames);
    for (const sh of tl.shots) expect(sh.frames).toBeGreaterThan(sh.fadeInFrames);
  });
});
