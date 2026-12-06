import { describe, expect, it } from "vitest";
import type { Shot } from "@/lib/story/storyboard";
import { clampEdl, defaultEdl, edlSchema, shotIdOf, type DirectorShot } from "./edl";
import { coldOpenShots as pureColdOpenShots, moodOfShot as pureMoodOfShot, musicMoodSegments } from "./history-defaults";

function shot(id: string, start: number, end: number, extra: Partial<DirectorShot> = {}): DirectorShot {
  return { id, start, end, ...extra };
}

function toShot(directorShot: DirectorShot): Shot {
  return {
    kind: directorShot.kind ?? "art",
    from: 0,
    to: 0,
    camera: directorShot.camera ?? "hold",
    sfx: (directorShot.sfx ?? []) as Shot["sfx"],
    battles: directorShot.battles,
    route: directorShot.route,
    places: directorShot.places,
    start: directorShot.start,
    end: directorShot.end,
  };
}

type IndexedShot = Shot & { sourceIndex: number };

function toIndexedShots(shots: DirectorShot[]): IndexedShot[] {
  return shots.map((s, i) => ({ ...toShot(s), sourceIndex: i }));
}

const HISTORY_SHOTS: DirectorShot[] = [
  shot(shotIdOf(0), 0, 4, { kind: "map", camera: "hold" }),
  shot(shotIdOf(1), 4, 8, { kind: "map", camera: "push", battles: ["Bạch Đằng"] }),
  shot(shotIdOf(2), 8, 12, { kind: "card", camera: "pan" }),
];

const LIFE_SHOTS: DirectorShot[] = [shot(shotIdOf(0), 0, 5), shot(shotIdOf(1), 5, 10), shot(shotIdOf(2), 10, 15)];

describe("shotIdOf", () => {
  it("đánh số 4 chữ số ổn định", () => {
    expect(shotIdOf(0)).toBe("s0000");
    expect(shotIdOf(12)).toBe("s0012");
    expect(shotIdOf(345)).toBe("s0345");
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

  it("chuyện đời: máy quay xoay vòng mặc định zoom ≤5% (LIFE-VOICE-CLEAN AC-4) — kênh lịch sử không đụng tới", () => {
    const shots: DirectorShot[] = [shot(shotIdOf(0), 0, 5), shot(shotIdOf(1), 5, 10), shot(shotIdOf(2), 10, 15)];
    const edl = defaultEdl(shots, "chuyen-doi");
    for (const s of edl.shots) expect(s.camera.zoomTo - s.camera.zoomFrom).toBeLessThanOrEqual(0.0501);
    // Lịch sử vẫn dùng máy quay cố định cũ (push 1,03→1,12), không đổi theo DEFAULT_SHOT_ZOOM.
    const history = defaultEdl(HISTORY_SHOTS, "lich-su");
    expect(history.shots[1].camera).toEqual({ move: "push_in", zoomFrom: 1.03, zoomTo: 1.12 });
  });

  it("mood suy đúng theo kind/route/battles thật — KHÔNG bị ép thành 'art' (bug đã sửa)", () => {
    const shots: DirectorShot[] = [
      shot(shotIdOf(0), 0, 4, { kind: "map", route: ["A", "B"] }),
      shot(shotIdOf(1), 4, 8, { kind: "map", battles: ["Bạch Đằng"] }),
      shot(shotIdOf(2), 8, 12, { kind: "card" }),
      shot(shotIdOf(3), 12, 16, { kind: "art" }),
    ];
    const expectedMoods = shots.map((s, i) => pureMoodOfShot(toShot(s), i === shots.length - 1));
    expect(expectedMoods).toEqual(["march", "battle", "calm", "elegy"]);

    const edl = defaultEdl(shots, "lich-su");
    const expectedSegments = musicMoodSegments(shots.map(toShot));
    expect(edl.music.map((m) => ({ from: m.from, to: m.to, mood: m.mood }))).toEqual(
      expectedSegments.map((s) => ({ from: s.start, to: s.end, mood: s.mood })),
    );
  });

  it("mở đầu chọn cảnh đúng theo tension (map được ưu tiên) — khớp coldOpenShots thuần", () => {
    const manyShots: DirectorShot[] = Array.from({ length: 20 }, (_, i) =>
      shot(shotIdOf(i), i * 5, i * 5 + 5, {
        kind: i % 5 === 0 ? "map" : "art",
        ...(i % 7 === 3 ? { battles: [`Trận ${i}`] } : {}),
      }),
    );
    const edl = defaultEdl(manyShots, "lich-su");
    const expectedOpen = pureColdOpenShots(toIndexedShots(manyShots)) as IndexedShot[];
    const expectedIds = expectedOpen.map((openShot) => manyShots[openShot.sourceIndex].id);
    expect(edl.coldOpen.shotIds).toEqual(expectedIds);
  });
});

describe("clampEdl", () => {
  it("raw không phải object → trả defaultEdl, fixes[0] chứa 'EDL hỏng'", () => {
    const { edl, fixes } = clampEdl("not-an-object", HISTORY_SHOTS, "lich-su", 12);
    expect(edl).toEqual(defaultEdl(HISTORY_SHOTS, "lich-su"));
    expect(fixes[0]).toContain("EDL hỏng");
  });

  it("raw = {} khớp đúng defaultEdl ở cả 2 kênh (không fix giả)", () => {
    for (const [channel, shots] of [
      ["lich-su", HISTORY_SHOTS],
      ["chuyen-doi", LIFE_SHOTS],
    ] as const) {
      const { edl, fixes } = clampEdl({}, shots, channel, shots.at(-1)!.end);
      expect(edl).toEqual(defaultEdl(shots, channel));
      expect(fixes).toEqual([]);
    }
  });

  it("thiếu raw.music/raw.sfx → giữ mặc định của kênh (không rỗng)", () => {
    const { edl } = clampEdl({ shots: [] }, HISTORY_SHOTS, "lich-su", 12);
    const base = defaultEdl(HISTORY_SHOTS, "lich-su");
    expect(edl.music).toEqual(base.music);
    expect(edl.sfx).toEqual(base.sfx);
  });

  it("transitionIn.type lạ ở lịch sử bị kẹp về cut, fixes có 1 dòng", () => {
    const raw = { shots: [{ shotId: shotIdOf(0), transitionIn: { type: "flash", seconds: 0.5 } }] };
    const { edl, fixes } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12);
    expect(edl.shots[0].transitionIn.type).toBe("cut");
    expect(fixes).toHaveLength(1);
  });

  it("transitionIn.seconds vượt xa bị kẹp theo trần kênh và 40% độ dài shot (lịch sử: 1.2s)", () => {
    const raw = { shots: [{ shotId: shotIdOf(0), transitionIn: { type: "ink", seconds: 30 } }] };
    const { edl } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12); // shot0 dài 4s → trần 1.2s thấp hơn 40%=1.6s
    expect(edl.shots[0].transitionIn).toEqual({ type: "ink", seconds: 1.2 });
  });

  it("chuyện đời: trần giây chuyển cảnh thấp hơn (1.0s)", () => {
    const shots: DirectorShot[] = [shot(shotIdOf(0), 0, 2), shot(shotIdOf(1), 2, 10)];
    const raw = { shots: [{ shotId: shotIdOf(1), transitionIn: { type: "dip_black", seconds: 30 } }] };
    const { edl } = clampEdl(raw, shots, "chuyen-doi", 10); // shot1 dài 8s → 40%=3.2s, trần kênh 1.0s thấp hơn
    expect(edl.shots[1].transitionIn).toEqual({ type: "dip_black", seconds: 1.0 });
  });

  it("zoomTo vượt biên bị kẹp về maxZoom, zoomFrom NaN về 1.0", () => {
    const raw = { shots: [{ shotId: shotIdOf(0), camera: { move: "hold", zoomFrom: NaN, zoomTo: 1.5 } }] };
    const { edl } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12);
    expect(edl.shots[0].camera.zoomTo).toBe(1.12);
    expect(edl.shots[0].camera.zoomFrom).toBe(1.0);
  });

  it("camera.move không hỗ trợ ở kênh → giữ máy mặc định (không đổi lung tung)", () => {
    const raw = { shots: [{ shotId: shotIdOf(1), camera: { move: "tilt_up", zoomFrom: 1.0, zoomTo: 1.0 } }] };
    const { edl } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12);
    expect(edl.shots[1].camera.move).toBe("push_in");
  });

  it("shotId lạ bị bỏ, shot thiếu điền từ defaultEdl, shot trùng giữ cái đầu, thứ tự theo đạo diễn", () => {
    const raw = {
      shots: [
        { shotId: "s9999", emotion: "dread" },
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

  it("quá maxNonCutPerMinute (3, lịch sử) → chuyển cảnh thừa (xuất hiện sau) thành cut", () => {
    const manyShots: DirectorShot[] = Array.from({ length: 8 }, (_, i) => shot(shotIdOf(i), i * 5, i * 5 + 5));
    const raw = { shots: manyShots.map((s) => ({ shotId: s.id, transitionIn: { type: "ink", seconds: 0.3 } })) };
    const { edl, fixes } = clampEdl(raw, manyShots, "lich-su", 40);
    const nonCutCount = edl.shots.filter((s) => s.transitionIn.type !== "cut").length;
    expect(nonCutCount).toBe(3);
    expect(edl.shots[3].transitionIn.type).toBe("cut");
    expect(edl.shots[7].transitionIn.type).toBe("cut");
    expect(fixes.some((f) => f.includes("chuyển cảnh/phút"))).toBe(true);
  });

  it("quá maxNonCutPerMinute ở vòng sửa → ưu tiên ép shot VỪA VÁ (patchedIds) thành cut, giữ shot cũ nguyên", () => {
    const manyShots: DirectorShot[] = Array.from({ length: 8 }, (_, i) => shot(shotIdOf(i), i * 5, i * 5 + 5));
    const raw = { shots: manyShots.map((s) => ({ shotId: s.id, transitionIn: { type: "ink", seconds: 0.3 } })) };
    // Shot 0 và 1 (cũ, chưa sửa) đã chiếm chỗ; shot 2 và 3 vừa được Film Editor vá ở vòng sửa — dù xuất
    // hiện trước shot 4-7 trong phút đầu, phải là shot bị ép cut trước (không phải shot cũ 0/1).
    const patchedIds = new Set([shotIdOf(2), shotIdOf(3)]);
    const { edl } = clampEdl(raw, manyShots, "lich-su", 40, patchedIds);
    const nonCutIds = edl.shots.filter((s) => s.transitionIn.type !== "cut").map((s) => s.shotId);
    expect(nonCutIds).toEqual([shotIdOf(0), shotIdOf(1), shotIdOf(4)]);
    expect(edl.shots[2].transitionIn.type).toBe("cut");
    expect(edl.shots[3].transitionIn.type).toBe("cut");
  });

  it("chuyện đời: crossfade KHÔNG tính vào trần/phút, dip_black mới tính", () => {
    const manyShots: DirectorShot[] = Array.from({ length: 8 }, (_, i) => shot(shotIdOf(i), i * 5, i * 5 + 5));
    const rawCrossfade = { shots: manyShots.map((s) => ({ shotId: s.id, transitionIn: { type: "crossfade", seconds: 0.5 } })) };
    const { edl: edlCross } = clampEdl(rawCrossfade, manyShots, "chuyen-doi", 40);
    expect(edlCross.shots.every((s) => s.transitionIn.type === "crossfade")).toBe(true);

    const rawDip = { shots: manyShots.map((s) => ({ shotId: s.id, transitionIn: { type: "dip_black", seconds: 0.5 } })) };
    const { edl: edlDip } = clampEdl(rawDip, manyShots, "chuyen-doi", 40);
    expect(edlDip.shots.filter((s) => s.transitionIn.type !== "cut")).toHaveLength(3);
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
    expect(edl.music).toHaveLength(1);
    expect(fixes.some((f) => f.includes("chồng nhau"))).toBe(true);
  });

  it("music.from/to NaN bị coi là 0/bỏ, không ném lỗi", () => {
    const raw = { music: [{ from: NaN, to: NaN, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] }] };
    const { edl } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12);
    expect(edl.music).toEqual([]);
  });

  it("music.mood lạ → mood mặc định của đoạn đó theo defaultEdl (lịch sử)", () => {
    const raw = { music: [{ from: 0, to: 4, mood: "epic_build", gain: 0.3, swellAt: [], dropAt: [] }] };
    const { edl } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12);
    const base = defaultEdl(HISTORY_SHOTS, "lich-su");
    expect(edl.music[0].mood).toBe(base.music[0].mood);
  });

  it("sfx.at âm hoặc vượt seconds bị bỏ; gain kẹp [0, 1.5]; duration kẹp ≤10s", () => {
    const raw = {
      sfx: [
        { type: "drum", at: -1, duration: 1, gain: 1 },
        { type: "drum", at: 999, duration: 1, gain: 1 },
        { type: "drum", at: 2, duration: 999, gain: 5 },
      ],
    };
    const { edl, fixes } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12);
    expect(edl.sfx).toHaveLength(1);
    expect(edl.sfx[0].gain).toBe(1.5);
    expect(edl.sfx[0].duration).toBe(10);
    expect(fixes.filter((f) => f.includes("sfx.at"))).toHaveLength(2);
  });

  it("sfx tối đa 4 cái mỗi phút video, thừa (muộn hơn trong phút) bị bỏ", () => {
    const raw = { sfx: Array.from({ length: 6 }, (_, i) => ({ type: "drum", at: i * 2, duration: 1, gain: 1 })) };
    const { edl, fixes } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12);
    expect(edl.sfx.map((s) => s.at)).toEqual([0, 2, 4, 6]);
    expect(fixes.some((f) => f.includes("sfx/phút"))).toBe(true);
  });

  it("coldOpen.shotIds lạ bị bỏ; seconds kẹp [30,45] khi đủ tư liệu nguồn (lịch sử)", () => {
    const manyShots: DirectorShot[] = Array.from({ length: 12 }, (_, i) => shot(shotIdOf(i), i * 5, i * 5 + 5));
    const chosenIds = manyShots.slice(0, 9).map((s) => s.id); // 9 * 5s = 45s tư liệu
    const raw = { coldOpen: { shotIds: [...chosenIds, "s9999"], seconds: 5 } };
    const { edl, fixes } = clampEdl(raw, manyShots, "lich-su", 60);
    expect(edl.coldOpen.shotIds).toEqual(chosenIds);
    expect(edl.coldOpen.seconds).toBe(30);
    expect(fixes.some((f) => f.includes("coldOpen.shotIds"))).toBe(true);
    expect(fixes.some((f) => f.includes("coldOpen.seconds"))).toBe(true);
  });

  it("coldOpen dùng mặc định khi tư liệu nguồn không đủ 30s (lịch sử)", () => {
    const raw = { coldOpen: { shotIds: [shotIdOf(0), shotIdOf(1)], seconds: 40 } }; // chỉ 8s tư liệu
    const { edl, fixes } = clampEdl(raw, HISTORY_SHOTS, "lich-su", 12);
    expect(edl.coldOpen).toEqual(defaultEdl(HISTORY_SHOTS, "lich-su").coldOpen);
    expect(fixes.some((f) => f.includes("không đủ"))).toBe(true);
  });

  it("coldOpen.shotIds lặp không được tính nhiều lần tư liệu — thiếu tư liệu thật thì dùng mặc định", () => {
    const shots: DirectorShot[] = [shot(shotIdOf(0), 0, 2)]; // chỉ 2s tư liệu thật, không phải 40s nếu đếm cả 20 lần lặp
    const raw = { coldOpen: { shotIds: Array(20).fill(shotIdOf(0)), seconds: 30 } };
    const { edl, fixes } = clampEdl(raw, shots, "lich-su", 2);
    expect(edl.coldOpen).toEqual(defaultEdl(shots, "lich-su").coldOpen);
    expect(fixes.some((f) => f.includes("trùng"))).toBe(true);
    expect(fixes.some((f) => f.includes("không đủ"))).toBe(true);
  });

  it("chuyện đời: coldOpen luôn rỗng dù AI gửi gì", () => {
    const raw = { coldOpen: { shotIds: [shotIdOf(0)], seconds: 40 } };
    const { edl } = clampEdl(raw, LIFE_SHOTS, "chuyen-doi", 15);
    expect(edl.coldOpen).toEqual({ shotIds: [], seconds: 0 });
  });
});
