import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultEdl, shotIdOf } from "@/lib/crew/edl";
import type { RadioEditorSegment } from "@/lib/radio-editor/types";

const shotCalls: unknown[][] = [];
const crossfadeCalls: unknown[][] = [];
vi.mock("./render", () => ({
  LIFE_FRAMES: [{ x: 0, y: 0, w: 1 }, { x: 0.12, y: 0.04, w: 0.76 }],
  LIFE_SHOT_SECONDS: 8,
  NORMAL: { scale: 2, sharpen: true, fps: 30, vignette: true, crf: 22, tag: "2e" },
  shot: async (...args: unknown[]) => { shotCalls.push(args); },
  crossfadeGroup: async (...args: unknown[]) => { crossfadeCalls.push(args); },
  xfadeNameOf: (fx: string) => (fx === "dip_black" ? "fadeblack" : "fade"),
}));

const { renderLifeSceneMotion } = await import("./life-scene-motion");

const edl = defaultEdl([{ id: shotIdOf(0), start: 0, end: 8 }, { id: shotIdOf(1), start: 8, end: 16 }], "chuyen-doi");

function segment(overrides: Partial<RadioEditorSegment>): RadioEditorSegment {
  return { index: 1, start: 8, end: 16, scene: "village" as never, clipId: null, posterUrl: null, firstLine: "", portraitFile: "long-img-1.jpg", needsTts: false, originalShot: edl.shots[1], ...overrides };
}

describe("renderLifeSceneMotion", () => {
  beforeEach(() => {
    shotCalls.length = 0;
    crossfadeCalls.length = 0;
  });

  it("AC camera-motion: sửa phụ đề giữ motion và zoom của shot EDL", async () => {
    const picked = { ...edl.shots[1], camera: { move: "pan_right" as const, zoomFrom: 1.1, zoomTo: 1.2 } };
    await renderLifeSceneMotion({ dir: "/tmp", image: "a.jpg", segment: segment({ originalShot: picked }), seconds: 8, out: "o.mp4" });

    const [, , seconds, , , motion, , , , zoom] = shotCalls[0];
    expect({ seconds, motion, zoom }).toEqual({ seconds: 8, motion: "right", zoom: 0.1 });
  });

  it("AC camera-motion: shot gốc là clip i2v hoặc EDL thiếu dùng motion mặc định của ảnh tĩnh", async () => {
    const hero = { ...edl.shots[1], emphasis: ["hero_clip" as const], camera: { move: "pan_right" as const, zoomFrom: 1.1, zoomTo: 1.2 } };
    await renderLifeSceneMotion({ dir: "/tmp", image: "a.jpg", segment: segment({ originalShot: hero }), seconds: 8, out: "o.mp4" });
    await renderLifeSceneMotion({ dir: "/tmp", image: "a.jpg", segment: segment({ originalShot: undefined }), seconds: 8, out: "o.mp4" });

    const motions = shotCalls.map(call => [call[5], call[9]]);
    expect(motions).toEqual([["out", 0.05], ["out", 0.05]]);
  });

  it("AC camera-motion: cảnh dài chia shot và hoà sang shot sau", async () => {
    await renderLifeSceneMotion({ dir: "/tmp", image: "a.jpg", segment: segment({}), seconds: 16, out: "o.mp4" });

    const clips = crossfadeCalls[0][0] as { seconds: number }[];
    expect(clips).toHaveLength(2);
    expect(clips[0].seconds).toBeGreaterThan(8);
  });
});
