import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Edl } from "@/lib/crew/edl";
import { duration, ffmpeg } from "./ffmpeg";
import { cameraFilter, coldOpenFromEdl, joinWithTransitions, musicPlanFromEdl, planTransitions, sfxEventsFromEdl } from "./history-transitions";

const EDL_VERSION = 1;

/** EDL tối giản cho test — chỉ điền field đang được hàm dưới kiểm tra, còn lại giữ giá trị trung lập. */
function baseEdl(overrides: Partial<Edl> = {}): Edl {
  return {
    version: EDL_VERSION,
    shots: [],
    music: [],
    sfx: [],
    coldOpen: { shotIds: [], seconds: 0 },
    notes: "",
    ...overrides,
  };
}

function shotEntry(shotId: string, transitionIn: Edl["shots"][number]["transitionIn"]): Edl["shots"][number] {
  return {
    shotId,
    emotion: "calm",
    pace: "normal",
    camera: { move: "hold", zoomFrom: 1, zoomTo: 1.02 },
    transitionIn,
    grade: "sepia_warm",
    emphasis: [],
  };
}

describe("cameraFilter", () => {
  it("hold khớp đúng chuỗi zoompan cũ của renderer (z=1.02, giữa khung)", () => {
    const got = cameraFilter({ move: "hold", zoomFrom: 1, zoomTo: 1.02 }, 125, 1920, 1080);
    expect(got).toBe("zoompan=z=1.02:x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=125:s=1920x1080:fps=25");
  });

  it("push_in đổi zoom dần từ zoomFrom đến zoomTo, giữ ảnh ở giữa khung", () => {
    const got = cameraFilter({ move: "push_in", zoomFrom: 1.03, zoomTo: 1.12 }, 100, 1920, 1080);
    expect(got).toContain("z='1.03+0.0900*on/100'");
    expect(got).toContain("x='(iw-iw/zoom)/2'");
  });

  it("pan_right lia máy sang phải, giữ zoom cố định ở zoomTo", () => {
    const got = cameraFilter({ move: "pan_right", zoomFrom: 1.12, zoomTo: 1.12 }, 100, 1920, 1080);
    expect(got).toContain("z=1.12");
    expect(got).toContain("x='(iw-iw/zoom)*on/100'");
  });
});

describe("planTransitions", () => {
  it("bỏ chuyển cảnh cut, chỉ giữ mực/khói/đen theo đúng vị trí cảnh đến", () => {
    const edl = baseEdl({
      shots: [
        shotEntry("s0000", { type: "cut", seconds: 0.4 }),
        shotEntry("s0001", { type: "ink", seconds: 0.4 }),
        shotEntry("s0002", { type: "cut", seconds: 0.4 }),
        shotEntry("s0003", { type: "dip_black", seconds: 0.5 }),
      ],
    });
    const plan = planTransitions(edl, ["a.mp4", "b.mp4", "c.mp4", "d.mp4"]);
    expect(plan).toEqual([
      { index: 1, type: "ink", seconds: 0.4 },
      { index: 3, type: "dip_black", seconds: 0.5 },
    ]);
  });

  it("shot đầu luôn bị bỏ dù AI gửi chuyển cảnh (không có cảnh trước để chồng)", () => {
    const edl = baseEdl({ shots: [shotEntry("s0000", { type: "ink", seconds: 0.4 })] });
    expect(planTransitions(edl, ["a.mp4"])).toEqual([]);
  });
});

describe("musicPlanFromEdl", () => {
  it("trả đúng đoạn, mood và gain của EDL, cắt theo độ dài video", () => {
    const edl = baseEdl({
      music: [
        { from: 0, to: 10, mood: "march", gain: 0.3, swellAt: [], dropAt: [] },
        { from: 10, to: 30, mood: "battle", gain: 0.5, swellAt: [], dropAt: [] },
      ],
    });
    const plan = musicPlanFromEdl(edl, 20);
    expect(plan).toHaveLength(2);
    expect(plan[0]).toMatchObject({ mood: "march", start: 0, end: 10, gain: 0.3 });
    expect(plan[1]).toMatchObject({ mood: "battle", start: 10, end: 20, gain: 0.5 });
    expect(plan[0].file).toMatch(/\.mp3$/);
  });
});

describe("sfxEventsFromEdl", () => {
  it("trả thẳng danh sách sfx của EDL (đã kẹp biên kênh ở Film Editor)", () => {
    const edl = baseEdl({ sfx: [{ type: "drum", at: 1.2, duration: 1.6, gain: 1.3 }] });
    expect(sfxEventsFromEdl(edl)).toEqual(edl.sfx);
  });
});

describe("coldOpenFromEdl", () => {
  const shots = [
    { kind: "art" as const, from: 0, to: 1, start: 0, end: 5, camera: "hold" as const, sfx: [] },
    { kind: "map" as const, from: 1, to: 2, start: 5, end: 10, camera: "hold" as const, sfx: [] },
    { kind: "card" as const, from: 2, to: 3, start: 10, end: 15, camera: "hold" as const, sfx: [] },
  ];

  it("chọn đúng shot theo id Film Editor nêu, chia đều tổng giây (kẹp ở 2.5s/cảnh), nối liền từ 0", () => {
    const edl = baseEdl({ coldOpen: { shotIds: ["s0002", "s0000"], seconds: 5 } });
    const open = coldOpenFromEdl(edl, shots);
    expect(open).toHaveLength(2);
    expect(open[0].kind).toBe("card");
    expect(open[1].kind).toBe("art");
    expect(open[0].start).toBe(0);
    expect(open[0].end).toBe(2.5);
    expect(open[1].start).toBe(2.5);
    expect(open[1].end).toBe(5);
  });

  it("id lạ (không khớp shot nào) bị bỏ, không ném lỗi", () => {
    const edl = baseEdl({ coldOpen: { shotIds: ["s9999", "s0001"], seconds: 10 } });
    expect(coldOpenFromEdl(edl, shots).map((s) => s.kind)).toEqual(["map"]);
  });
});

describe("joinWithTransitions (ffmpeg thật)", () => {
  it("3 clip màu 2s, 1 chuyển cảnh ink 0.4s ở giữa → tổng độ dài vẫn 6.0±0.05s (chuyển cảnh không ăn giọng đọc)", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "transitions-"));
    const colors = ["red", "green", "blue"];
    const files = await Promise.all(
      colors.map(async (color, i) => {
        const file = path.join(dir, `clip-${i}.mp4`);
        await ffmpeg(["-f", "lavfi", "-i", `color=c=${color}:s=320x180:d=2:r=25`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", file]);
        return file;
      }),
    );
    const out = path.join(dir, "joined.mp4");
    await joinWithTransitions(files, [{ index: 1, type: "ink", seconds: 0.4 }], out);
    expect(await duration(out)).toBeCloseTo(6.0, 1);
  }, 30_000);

  it("toàn cắt thẳng (không chuyển cảnh nào) → nối nguyên vẹn, độ dài bằng tổng các cảnh", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "transitions-cut-"));
    const files = await Promise.all(
      [0, 1].map(async (i) => {
        const file = path.join(dir, `cut-${i}.mp4`);
        await ffmpeg(["-f", "lavfi", "-i", "color=c=white:s=320x180:d=1:r=25", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", file]);
        return file;
      }),
    );
    const out = path.join(dir, "joined-cut.mp4");
    await joinWithTransitions(files, [], out);
    expect(await duration(out)).toBeCloseTo(2.0, 1);
  }, 30_000);
});
