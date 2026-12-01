import { describe, expect, it } from "vitest";
import { clampEdl, defaultEdl, edlSchema, shotIdOf, type DirectorShot } from "./edl";

function shot(id: string, start: number, end: number, extra: Partial<DirectorShot> = {}): DirectorShot {
  return { id, start, end, ...extra };
}

const HISTORY_SHOTS: DirectorShot[] = [
  shot(shotIdOf(0), 0, 4, { kind: "map", camera: "hold" }),
  shot(shotIdOf(1), 4, 8, { kind: "map", camera: "push", battles: ["Bạch Đằng"] }),
  shot(shotIdOf(2), 8, 12, { kind: "card", camera: "pan" }),
];

describe("shotIdOf", () => {
  it("đánh số 3 chữ số ổn định", () => {
    expect(shotIdOf(0)).toBe("s000");
    expect(shotIdOf(12)).toBe("s012");
    expect(shotIdOf(345)).toBe("s345");
  });
});

describe("defaultEdl", () => {
  it("tái tạo đúng hành vi hiện tại cho kênh lịch sử và khớp edlSchema", () => {
    const edl = defaultEdl(HISTORY_SHOTS, "lich-su");
    expect(() => edlSchema.parse(edl)).not.toThrow();
    expect(edl.shots.map((s) => s.shotId)).toEqual(HISTORY_SHOTS.map((s) => s.id));
    expect(edl.shots.every((s) => s.transitionIn.type === "cut")).toBe(true);
    expect(edl.shots[1].camera).toEqual({ move: "push_in", zoomFrom: 1.03, zoomTo: 1.12 });
    expect(edl.shots.every((s) => s.grade === "sepia_warm")).toBe(true);
    expect(edl.music.length).toBeGreaterThan(0);
  });

  it("chuyện đời: crossfade mặc định trừ shot đầu, không mở đầu trailer", () => {
    const shots: DirectorShot[] = [shot(shotIdOf(0), 0, 5), shot(shotIdOf(1), 5, 10)];
    const edl = defaultEdl(shots, "chuyen-doi");
    expect(() => edlSchema.parse(edl)).not.toThrow();
    expect(edl.shots[0].transitionIn).toEqual({ type: "cut", seconds: 0.4 });
    expect(edl.shots[1].transitionIn).toEqual({ type: "crossfade", seconds: 0.8 });
    expect(edl.shots.every((s) => s.grade === "neutral")).toBe(true);
    expect(edl.coldOpen).toEqual({ shotIds: [], seconds: 0 });
  });
});

describe("clampEdl", () => {
  it("raw không phải object → trả defaultEdl, fixes[0] chứa 'EDL hỏng'", () => {
    const { edl, fixes } = clampEdl("not-an-object", HISTORY_SHOTS, "lich-su", 12);
    expect(edl).toEqual(defaultEdl(HISTORY_SHOTS, "lich-su"));
    expect(fixes[0]).toContain("EDL hỏng");
  });

  it("transitionIn.type lạ ở lịch sử bị kẹp về cut, fixes có 1 dòng", () => {
    const raw = { shots: [{ shotId: shotIdOf(0), transitionIn: { type: "flash", seconds: 0.5 } }] };
    const { edl, fixes } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12);
    expect(edl.shots[0].transitionIn.type).toBe("cut");
    expect(fixes).toHaveLength(1);
  });

  it("zoomTo vượt biên bị kẹp về maxZoom, zoomFrom NaN về 1.0", () => {
    const raw = { shots: [{ shotId: shotIdOf(0), camera: { move: "hold", zoomFrom: NaN, zoomTo: 1.5 } }] };
    const { edl } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12);
    expect(edl.shots[0].camera.zoomTo).toBe(1.12);
    expect(edl.shots[0].camera.zoomFrom).toBe(1.0);
  });

  it("shotId lạ bị bỏ, shot thiếu điền từ defaultEdl, shot trùng giữ cái đầu, thứ tự theo đạo diễn", () => {
    const raw = {
      shots: [
        { shotId: "s999", emotion: "dread" },
        { shotId: shotIdOf(2), emotion: "triumph" },
        { shotId: shotIdOf(0), emotion: "awe" },
        { shotId: shotIdOf(0), emotion: "dread" },
      ],
    };
    const { edl } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12);
    expect(edl.shots.map((s) => s.shotId)).toEqual([shotIdOf(0), shotIdOf(1), shotIdOf(2)]);
    expect(edl.shots[0].emotion).toBe("awe");
    expect(edl.shots[1].emotion).toBe(defaultEdl(HISTORY_SHOTS, "lich-su").shots[1].emotion);
    expect(edl.shots[2].emotion).toBe("triumph");
  });

  it("quá maxNonCutPerMinute → chuyển cảnh thừa (xuất hiện sau) thành cut", () => {
    const manyShots: DirectorShot[] = Array.from({ length: 8 }, (_, i) => shot(shotIdOf(i), i * 5, i * 5 + 5));
    const raw = {
      shots: manyShots.map((s) => ({ shotId: s.id, transitionIn: { type: "ink", seconds: 0.3 } })),
    };
    const { edl, fixes } = clampEdl(raw, manyShots, "lich-su", 40);
    const nonCutCount = edl.shots.filter((s) => s.transitionIn.type !== "cut").length;
    expect(nonCutCount).toBe(6); // maxNonCutPerMinute lịch sử = 6, cả 8 shot cùng phút 0
    expect(edl.shots[6].transitionIn.type).toBe("cut");
    expect(edl.shots[7].transitionIn.type).toBe("cut");
    expect(fixes.some((f) => f.includes("chuyển cảnh/phút"))).toBe(true);
  });

  it("music.to > seconds bị cắt về seconds; đoạn chồng nhau cắt đoạn sau", () => {
    const raw = {
      music: [
        { from: 0, to: 20, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] },
        { from: 10, to: 30, mood: "battle", gain: 0.3, swellAt: [], dropAt: [] },
      ],
    };
    const { edl, fixes } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12);
    expect(edl.music[0]).toEqual({ from: 0, to: 12, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] });
    expect(edl.music).toHaveLength(1); // đoạn sau bị cắt hết (from >= to sau khi đẩy theo đoạn trước) nên bị bỏ
    expect(fixes.some((f) => f.includes("chồng nhau"))).toBe(true);
  });

  it("sfx.at âm hoặc vượt seconds bị bỏ; gain kẹp [0, 1.5]", () => {
    const raw = {
      sfx: [
        { type: "drum", at: -1, duration: 1, gain: 1 },
        { type: "drum", at: 999, duration: 1, gain: 1 },
        { type: "drum", at: 2, duration: 1, gain: 5 },
      ],
    };
    const { edl, fixes } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12);
    expect(edl.sfx).toHaveLength(1);
    expect(edl.sfx[0].gain).toBe(1.5);
    expect(fixes.filter((f) => f.includes("sfx.at"))).toHaveLength(2);
  });

  it("coldOpen.shotIds lạ bị bỏ; seconds kẹp [30,45] ở lịch sử", () => {
    const raw = { coldOpen: { shotIds: [shotIdOf(0), "s999"], seconds: 5 } };
    const { edl, fixes } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12);
    expect(edl.coldOpen.shotIds).toEqual([shotIdOf(0)]);
    expect(edl.coldOpen.seconds).toBe(30);
    expect(fixes.some((f) => f.includes("coldOpen.shotIds"))).toBe(true);
    expect(fixes.some((f) => f.includes("coldOpen.seconds"))).toBe(true);
  });
});
