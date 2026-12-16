import { describe, expect, it } from "vitest";
import { defaultEdl } from "@/lib/crew/edl";
import { isMotionClipScene, stillSceneMotionLabel } from "./scene-motion";

const [shot] = defaultEdl([{ id: "s0", start: 0, end: 8 }], "chuyen-doi").shots;

describe("scene-motion", () => {
  it("AC camera-motion: nhãn nói đúng ảnh tĩnh kèm chuyển động EDL", () => {
    expect(stillSceneMotionLabel({ originalShot: { ...shot, camera: { move: "push_in", zoomFrom: 1, zoomTo: 1.05 } } })).toBe("Ảnh tĩnh + lại gần");
  });

  it("AC camera-motion: thiếu EDL hoặc cảnh i2v dùng chuyển động mặc định", () => {
    const hero = { ...shot, emphasis: ["hero_clip" as const] };
    expect(stillSceneMotionLabel({})).toBe("Ảnh tĩnh + chuyển động mặc định");
    expect(stillSceneMotionLabel({ originalShot: hero })).toBe("Ảnh tĩnh + chuyển động mặc định");
    expect(isMotionClipScene({ originalShot: hero })).toBe(true);
    expect(isMotionClipScene({ originalShot: shot })).toBe(false);
  });
});
