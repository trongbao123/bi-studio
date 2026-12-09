import { describe, expect, it, vi } from "vitest";
import { defaultEdl, shotIdOf, type DirectorShot, type Edl } from "@/lib/crew/edl";
import { buildTimeline, edlCacheTag, fadesToNext, FADE, FPS, GROUP_SIZE, MOTIONS, planLongShots, QUICK_CUT, ZOOM, type ShotFrame } from "./render-timeline";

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

  it("không EDL: y hệt hành vi hôm nay (chụp lại toàn bộ kế hoạch)", () => {
    expect(planOf(3, 20, { shotSeconds: 10, frames: FRAMES })).toMatchSnapshot();
  });

  describe("có EDL (Film Editor, chuyện đời)", () => {
    const directorShots = (n: number, length: number): DirectorShot[] =>
      Array.from({ length: n }, (_, i) => ({ id: shotIdOf(i), start: i * length, end: (i + 1) * length }));

    /** `defaultEdl` + ép máy quay/chuyển cảnh của shot `index` theo đúng bảng ánh xạ task-7-brief.md. */
    const edlWith = (n: number, length: number, overrides: Record<number, Partial<Edl["shots"][number]>>): Edl => {
      const base = defaultEdl(directorShots(n, length), "chuyen-doi");
      return { ...base, shots: base.shots.map((shot, i) => ({ ...shot, ...overrides[i] })) };
    };

    it("bảng ánh xạ máy quay: push_in→in, pull_out→out, pan_left→left, pan_right→right, tilt_up→up, hold→in zoom 0", () => {
      const edl = edlWith(6, 10, {
        0: { camera: { move: "push_in", zoomFrom: 1.0, zoomTo: 1.08 } },
        1: { camera: { move: "pull_out", zoomFrom: 1.08, zoomTo: 1.0 } },
        2: { camera: { move: "pan_left", zoomFrom: 1.0, zoomTo: 1.05 } },
        3: { camera: { move: "pan_right", zoomFrom: 1.0, zoomTo: 1.05 } },
        4: { camera: { move: "tilt_up", zoomFrom: 1.0, zoomTo: 1.05 } },
        5: { camera: { move: "hold", zoomFrom: 1.0, zoomTo: 1.05 } },
      });
      const shots = planLongShots({ scenes: scenesOf(6, 10), actions: Array(6).fill(false), shotSeconds: 10, edl });
      // shotSeconds = độ dài cảnh → mỗi ảnh đúng 1 shot (k=0, shot đầu — chỗ EDL áp dụng).
      expect(shots.map((s) => s.motion)).toEqual(["in", "out", "left", "right", "up", "in"]);
      expect(shots.map((s) => Number(s.zoom.toFixed(4)))).toEqual([0.08, 0.08, 0.05, 0.05, 0.05, 0]);
    });

    it("fade theo transitionIn: cut=0, crossfade/dip_black=đúng số giây Editor chọn; fx dip_black đổi kiểu hoà", () => {
      const edl = edlWith(4, 10, {
        1: { transitionIn: { type: "cut", seconds: 0.4 } },
        2: { transitionIn: { type: "crossfade", seconds: 0.6 } },
        3: { transitionIn: { type: "dip_black", seconds: 0.5 } },
      });
      const shots = planLongShots({ scenes: scenesOf(4, 10), actions: Array(4).fill(false), shotSeconds: 10, edl });
      // Shot ĐẦU TIÊN của toàn bộ kế hoạch (ảnh 0) không có cảnh trước để hoà vào — `fade` của nó luôn giữ hằng
      // `FADE` mặc định hôm nay dù EDL ghi gì (xem test "defaultEdl tái tạo ĐÚNG kế hoạch hôm nay" bên dưới).
      expect(shots[0].fade).toBe(FADE);
      expect(shots.map((s) => s.fade).slice(1)).toEqual([0, 0.6, 0.5]);
      expect(shots.map((s) => s.fx)).toEqual(["fade", "fade", "fade", "dip_black"]);
    });

    it("shot phụ (k>0) trong cùng ảnh KHÔNG đổi theo EDL — vẫn xoay vòng/QUICK_CUT như hôm nay", () => {
      const edl = edlWith(1, 40, { 0: { camera: { move: "pan_left", zoomFrom: 1.0, zoomTo: 1.05 }, transitionIn: { type: "dip_black", seconds: 0.5 } } });
      const withEdl = planLongShots({ scenes: scenesOf(1, 40), actions: [false], shotSeconds: 8, frames: FRAMES, edl });
      const withoutEdl = planOf(1, 40, { shotSeconds: 8, frames: FRAMES });
      expect(withEdl[0].motion).toBe("left");
      expect(withEdl[0].zoom).toBeCloseTo(0.05);
      expect(withEdl.slice(1).map((s) => ({ motion: s.motion, fade: s.fade, zoom: s.zoom }))).toEqual(
        withoutEdl.slice(1).map((s) => ({ motion: s.motion, fade: s.fade, zoom: s.zoom })),
      );
    });

    it("EDL không phủ ảnh (thiếu shotId) → ảnh đó giữ hành vi mặc định (xoay vòng/FADE/ZOOM)", () => {
      const edl = edlWith(2, 10, {});
      const withoutShot0 = { ...edl, shots: edl.shots.filter((s) => s.shotId !== shotIdOf(0)) };
      const shots = planLongShots({ scenes: scenesOf(2, 10), actions: [false, false], shotSeconds: 10, edl: withoutShot0 });
      expect(shots[0].motion).toBe(MOTIONS[0]);
      expect(shots[0].zoom).toBe(ZOOM);
    });

    // Fix round 1 (review 9d90709): production LUÔN truyền `edl` (render.ts gọi runLifeFilmEditor trước buildVideo),
    // và AI lỗi/toàn bộ thì runFilmEditor lùi về `defaultEdl("chuyen-doi")` — nếu `defaultEdl` không tái tạo ĐÚNG
    // máy quay xoay vòng hôm nay thì MỌI video chuyện đời bị đứng hình ngay khi Film Editor không chạy được.
    it("defaultEdl('chuyen-doi') tái tạo ĐÚNG kế hoạch hôm nay — planLongShots với EDL mặc định = planLongShots không EDL", () => {
      for (const [n, length, opts] of [
        [5, 20, { shotSeconds: 10, frames: FRAMES }],
        [7, 40, { shotSeconds: 8 }],
        [3, 16, {}],
      ] as const) {
        const shots = directorShots(n, length);
        const edl = defaultEdl(shots, "chuyen-doi");
        const withEdl = planLongShots({ scenes: scenesOf(n, length), actions: Array(n).fill(false), ...opts, edl });
        const withoutEdl = planLongShots({ scenes: scenesOf(n, length), actions: Array(n).fill(false), ...opts });
        expect(withEdl).toEqual(withoutEdl);
      }
    });
  });
});

describe("edlCacheTag", () => {
  const shots: DirectorShot[] = [{ id: shotIdOf(0), start: 0, end: 10 }, { id: shotIdOf(1), start: 10, end: 20 }];

  it("không có EDL → rỗng (không đổi tên file cache của video chưa có Film Editor)", () => {
    expect(edlCacheTag(undefined)).toBe("");
  });

  it("EDL khác nội dung → tag khác; EDL giống nội dung (object khác nhưng cùng giá trị) → tag giống", () => {
    const a = defaultEdl(shots, "chuyen-doi");
    const b = defaultEdl(shots, "chuyen-doi");
    const changed: Edl = { ...a, shots: a.shots.map((s, i) => (i === 1 ? { ...s, transitionIn: { type: "dip_black", seconds: 0.5 } } : s)) };
    expect(edlCacheTag(a)).toBe(edlCacheTag(b));
    expect(edlCacheTag(a)).not.toBe(edlCacheTag(changed));
    expect(edlCacheTag(a)).toMatch(/^-e[0-9a-f]{8}$/);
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

  it("crossfadeGroup: chuyển cảnh cắt thẳng (fade=0) nối bằng concat, không sinh xfade duration=0 (#10013 hụt 22 phút)", async () => {
    const { crossfadeGroup } = await import("./render");
    ffmpegCalls.length = 0;
    await crossfadeGroup([
      { file: "a.mp4", seconds: 8.8, fade: 0, fx: "fade" },
      { file: "b.mp4", seconds: 8, fade: 0.8, fx: "fade" },
      { file: "c.mp4", seconds: 8, fade: 0, fx: "fade" },
      { file: "d.mp4", seconds: 8, fade: 0, fx: "fade" },
    ], "out.mp4");
    const graph = ffmpegCalls[0][ffmpegCalls[0].indexOf("-filter_complex") + 1];
    expect(graph).not.toMatch(/duration=0(?![.\d])/);
    expect(graph.match(/concat=n=2/g)).toHaveLength(2);
    expect(graph).toContain("xfade=transition=fade:duration=0.8:offset=8.000");
    for (let i = 0; i < 4; i++) expect(graph).toContain(`[${i}]settb=AVTB[i${i}]`);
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
