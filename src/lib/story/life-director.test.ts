import { describe, expect, it, vi } from "vitest";
import type { TextProvider } from "@/lib/ai/types";
import type { Cue } from "@/../pipeline/text";
import { composeLifePrompt, directLifeStory, densifyByPacing, LIFE_OPENING_DENSE_SECONDS, LIFE_OPENING_IMAGE_SECONDS, LIFE_IMAGE_PACING, LIFE_SCENE_MAX_SECONDS, lifeDirectorPrompt, lifePacingVersion, lifeSceneTarget, lifePlanTag, lifeScenesFromDirection, type LifeDirection } from "./life-director";

// 10 câu dài bằng nhau → giọng 100 giây thì mỗi câu ~10 giây (sentenceTimes quy theo tỉ lệ ký tự).
const story = Array.from({ length: 10 }, (_, i) => `Câu thứ ${i} ở đây.`).join(" ");
const cuesFor = (seconds: number): Cue[] => [{ start: 0, end: seconds, text: story }];

const direction = (scenes: Partial<LifeDirection["scenes"][number]>[]): LifeDirection => ({
  cast: [{ name: "Bà Hạnh", look: "64-year-old woman, grey bun, floral blouse" }, { name: "Tài", look: "42-year-old man, tanned, work shirt" }],
  places: [{ name: "Bếp nhà vợ", look: "small tiled kitchen, ceiling fan, cupboard" }],
  scenes: scenes.map((s) => ({ from: 0, to: 0, place: "Bếp nhà vợ", characters: ["Tài"], shot: "shot", closeUp: "close", hero: true, ...s })),
});

describe("lifeScenesFromDirection — cảnh theo diễn biến, không chia đều", () => {
  it("mốc giây theo câu đạo diễn chọn, nối liền từ 0 tới hết giọng", () => {
    const d = direction([{ from: 0, to: 3 }, { from: 4, to: 9 }]);
    const { scenes } = lifeScenesFromDirection({ direction: d, story, cues: cuesFor(100), seconds: 100, maxImages: 80, denseOpening: false });
    // sentenceTimes quy theo tỉ lệ ký tự (không tính dấu cách giữa câu) → sai số < 1 giây.
    expect(scenes).toHaveLength(2);
    expect(scenes[0].start).toBe(0);
    expect(Math.abs(scenes[0].end - 40)).toBeLessThan(1);
    expect(scenes[1].start).toBe(scenes[0].end);
    expect(scenes[1].end).toBe(100);
  });

  it("cảnh quá ngắn nhập vào cảnh trước (không chớp nhoáng)", () => {
    const d = direction([{ from: 0, to: 4 }, { from: 5, to: 5 }, { from: 6, to: 9 }]);
    // 1 câu = 10 giây < LIFE_SCENE_MIN_SECONDS (15) → gộp.
    expect(lifeScenesFromDirection({ direction: d, story, cues: cuesFor(100), seconds: 100, maxImages: 80, denseOpening: false }).scenes).toHaveLength(2);
  });

  it("cảnh quá dài tách đôi — nửa sau dùng cận cảnh (đổi khung, không lặp ảnh)", () => {
    const seconds = LIFE_SCENE_MAX_SECONDS * 2 + 10;
    const d = direction([{ from: 0, to: 9, shot: "WIDE", closeUp: "CLOSE" }]);
    const { scenes, prompts } = lifeScenesFromDirection({ direction: d, story, cues: cuesFor(seconds), seconds: seconds, maxImages: 80, denseOpening: false });
    expect(scenes).toHaveLength(2);
    expect(prompts[0].prompt.startsWith("WIDE")).toBe(true);
    expect(prompts[1].prompt.startsWith("CLOSE")).toBe(true);
  });

  it("không vượt trần số ảnh", () => {
    const d = direction(Array.from({ length: 10 }, (_, i) => ({ from: i, to: i })));
    expect(lifeScenesFromDirection({ direction: d, story, cues: cuesFor(400), seconds: 400, maxImages: 4, denseOpening: false }).scenes).toHaveLength(4);
  });

  it("cảnh AI trả trùng/lùi số câu bị bỏ (giữ thứ tự tăng dần)", () => {
    const d = direction([{ from: 0, to: 4 }, { from: 0, to: 2 }, { from: 5, to: 9 }]);
    expect(lifeScenesFromDirection({ direction: d, story, cues: cuesFor(100), seconds: 100, maxImages: 80, denseOpening: false }).scenes).toHaveLength(2);
  });
});

describe("lifeScenesFromDirection — mở đầu dày ảnh (120 giây đầu)", () => {
  // 40 câu để cảnh dài hơn 120 giây vẫn có câu chia đều.
  const longStory = Array.from({ length: 40 }, (_, i) => `Câu thứ ${i} ở đây.`).join(" ");
  const run = (seconds: number, scenes: Partial<LifeDirection["scenes"][number]>[], maxImages = 80) =>
    lifeScenesFromDirection({ direction: direction(scenes), story: longStory, cues: [{ start: 0, end: seconds, text: longStory }], seconds, maxImages });

  it("cảnh 0–100 giây tách thành các ảnh ≤ 15 giây, khung luân phiên shot / closeUp", () => {
    const { scenes, prompts } = run(100, [{ from: 0, to: 39, shot: "WIDE", closeUp: "CLOSE" }]);
    expect(scenes.length).toBe(Math.ceil(100 / LIFE_OPENING_IMAGE_SECONDS));
    for (const sc of scenes) expect(sc.end - sc.start).toBeLessThanOrEqual(LIFE_OPENING_IMAGE_SECONDS + 1e-6);
    expect(prompts.slice(0, 4).map((p) => p.prompt.split(".")[0])).toEqual(["WIDE", "CLOSE", "WIDE", "CLOSE"]);
    expect(scenes[0].start).toBe(0);
    expect(scenes.at(-1)!.end).toBe(100);
  });

  it("sau 120 giây giữ nguyên: một cảnh dài vẫn chỉ tách theo trần 120 giây", () => {
    const { scenes } = run(300, [{ from: 0, to: 39 }]);
    const dense = scenes.filter((sc) => sc.start < LIFE_OPENING_DENSE_SECONDS);
    const after = scenes.filter((sc) => sc.start >= LIFE_OPENING_DENSE_SECONDS);
    expect(dense.length).toBe(LIFE_OPENING_DENSE_SECONDS / LIFE_OPENING_IMAGE_SECONDS);
    expect(after.length).toBeLessThanOrEqual(2);
    for (const sc of after) expect(sc.end - sc.start).toBeGreaterThanOrEqual(LIFE_OPENING_IMAGE_SECONDS * 2);
  });

  it("cảnh liền nhau nối kín từ 0 tới hết giọng, không hở", () => {
    const { scenes } = run(250, [{ from: 0, to: 9 }, { from: 10, to: 39 }]);
    expect(scenes[0].start).toBe(0);
    for (let i = 1; i < scenes.length; i++) expect(scenes[i].start).toBeCloseTo(scenes[i - 1].end, 6);
    expect(scenes.at(-1)!.end).toBe(250);
  });

  it("trần số ảnh: gộp phần sau trước, vẫn giữ nhịp dày ở mở đầu nếu còn chỗ", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ from: i + 5 > 39 ? 39 : i + 5, to: i + 5 > 39 ? 39 : i + 5 }));
    const { scenes } = run(600, [{ from: 0, to: 4 }, ...many], 20);
    expect(scenes.length).toBeLessThanOrEqual(20);
    const dense = scenes.filter((sc) => sc.start < LIFE_OPENING_DENSE_SECONDS && sc.end <= LIFE_OPENING_DENSE_SECONDS);
    for (const sc of dense) expect(sc.end - sc.start).toBeLessThanOrEqual(LIFE_OPENING_IMAGE_SECONDS + 1e-6);
  });

  it("densifyByPacing: khoảng ngắn hoặc nằm sau mốc không đổi; dư sau mốc quá ngắn thì nuốt vào nhịp dày", () => {
    const base = { closeUp: false };
    expect(densifyByPacing({ start: 0, end: 14, ...base })).toHaveLength(1);
    expect(densifyByPacing({ start: 130, end: 400, ...base })).toHaveLength(1);
    const tail = densifyByPacing({ start: 0, end: 125, ...base });
    expect(tail.at(-1)!.end).toBe(125);
    expect(tail.every((x) => x.end - x.start <= LIFE_OPENING_IMAGE_SECONDS + 1e-6)).toBe(true);
  });

  it("denseOpening=false giữ đúng cách cũ", () => {
    const r = lifeScenesFromDirection({ direction: direction([{ from: 0, to: 39 }]), story: longStory, cues: [{ start: 0, end: 100, text: longStory }], seconds: 100, maxImages: 80, denseOpening: false });
    expect(r.scenes).toHaveLength(1);
  });
});

describe("composeLifePrompt — ngoại hình + bối cảnh CỐ ĐỊNH ghép vào mọi ảnh", () => {
  it("ghép khung hình + ngoại hình người có mặt + bối cảnh + phong cách kênh", () => {
    const d = direction([]);
    const p = composeLifePrompt(d, { from: 0, to: 0, place: "bếp nhà vợ", characters: ["Bà Hạnh", "Tài"], shot: "", closeUp: "", hero: true }, "She sets down the bowl");
    expect(p).toMatch(/^She sets down the bowl\. People: 64-year-old woman.*; 42-year-old man.*\. Setting: small tiled kitchen/);
    expect(p).toMatch(/cinematic film still/);
  });

  it("tên không có trong bảng thì bỏ qua, không chèn 'undefined'", () => {
    const p = composeLifePrompt(direction([]), { from: 0, to: 0, place: "Chợ", characters: ["Người lạ"], shot: "", closeUp: "", hero: false }, "Market");
    expect(p).not.toMatch(/undefined|People:|Setting:/);
  });
});

describe("lifeDirectorPrompt", () => {
  it("đánh số câu, yêu cầu cắt đúng chỗ đổi cảnh, không cắt giữa đối thoại", () => {
    const p = lifeDirectorPrompt("Câu một. Câu hai.", "look", 50).prompt;
    expect(p).toContain("[0] Câu một.");
    expect(p).toMatch(/CẮT CẢNH ĐÚNG CHỖ TRUYỆN ĐỔI CẢNH/);
    expect(p).toMatch(/KHÔNG cắt giữa một cuộc đối thoại/);
    expect(p).toContain("khoảng 50 cảnh");
  });
});

describe("nhịp ảnh theo phiên bản (VIEW-ENGINE-2 AC-4/AC-5)", () => {
  const sentenceCount = 400;
  const longStory = Array.from({ length: sentenceCount }, (_, i) => `Câu thứ ${i} ở đây.`).join(" ");
  const EPS = 1e-6;
  const MAX_V1_SECONDS = 15;
  const MAX_V2_MID_SECONDS = 25;
  const MAX_IMAGES = 80;
  /** Đạo diễn chia truyện thành `count` cảnh đều nhau theo số câu. */
  const evenScenes = (count: number) => {
    const edge = (k: number) => Math.round((k * sentenceCount) / count);
    return Array.from({ length: count }, (_, k) => ({ from: edge(k), to: edge(k + 1) - 1 }));
  };
  const plan = (o: { seconds: number; scenes: number; version: 1 | 2; maxImages?: number }) =>
    lifeScenesFromDirection({
      direction: direction(evenScenes(o.scenes)), story: longStory, cues: [{ start: 0, end: o.seconds, text: longStory }],
      seconds: o.seconds, maxImages: o.maxImages ?? MAX_IMAGES, pacingVersion: o.version,
    }).scenes;

  it("bảng LIFE_IMAGE_PACING: v1 = nhịp cũ (chỉ 120 giây đầu), v2 thêm bậc 120–600 giây ≤ 25 giây/ảnh", () => {
    expect(LIFE_IMAGE_PACING[1]).toEqual([{ until: 120, imageSeconds: 15 }]);
    expect(LIFE_IMAGE_PACING[2]).toEqual([{ until: 120, imageSeconds: 15 }, { until: 600, imageSeconds: 25 }]);
  });

  it.each([119, 120, 121])("biên 120 giây (%i s): mọi ảnh trong 120 giây đầu ≤ 15 giây, không sinh ảnh chớp nhoáng", (seconds) => {
    const scenes = plan({ seconds, scenes: 1, version: 2 });
    for (const sc of scenes) {
      expect(sc.end - sc.start).toBeLessThanOrEqual(MAX_V1_SECONDS + EPS);
      expect(sc.end - sc.start).toBeGreaterThanOrEqual(10);
    }
    expect(scenes.at(-1)!.end).toBe(seconds);
  });

  it.each([599, 600, 601])("biên 600 giây (%i s): ảnh 120–600 giây ≤ 25 giây, phần dư quá ngắn nuốt vào nhịp dày", (seconds) => {
    // Trần 80: phép thử này kiểm biên nhịp, không kiểm việc gộp khi video 10 phút chỉ có trần ~29 ảnh.
    const scenes = plan({ seconds, scenes: 8, version: 2, maxImages: 80 });
    for (const sc of scenes) {
      expect(sc.end - sc.start).toBeGreaterThanOrEqual(10);
      if (sc.end <= LIFE_IMAGE_PACING[2][0].until) expect(sc.end - sc.start).toBeLessThanOrEqual(MAX_V1_SECONDS + EPS);
      else if (sc.end <= seconds && sc.start < LIFE_IMAGE_PACING[2][1].until) expect(sc.end - sc.start).toBeLessThanOrEqual(MAX_V2_MID_SECONDS + EPS);
    }
  });

  it("v2: ảnh từ giây 120 tới 600 dày hơn v1 (cùng cảnh đạo diễn) nhưng v1 giữ nguyên như cũ", () => {
    const countBefore600 = (version: 1 | 2) => plan({ seconds: 1800, scenes: 12, version, maxImages: 80 }).filter((sc) => sc.end <= 600 + EPS).length;
    expect(countBefore600(2)).toBeGreaterThan(countBefore600(1));
    const v1 = plan({ seconds: 300, scenes: 1, version: 1, maxImages: 80 });
    expect(v1.filter((sc) => sc.start >= LIFE_OPENING_DENSE_SECONDS).length).toBeLessThanOrEqual(2);
  });

  // Thay cho phép thử cũ "tổng ảnh ≤ n cũ = round(giây/75)": yêu cầu đã đổi (chủ kênh 7/12/2026 — ưu tiên giữ chân) nên tổng ảnh
  // v2 được tăng vài ảnh để đuôi không vượt LIFE_SCENE_MAX_SECONDS; trần cứng là 80 ảnh.
  it.each([1500, 3600, 5760])("video %i giây: không ảnh nào > 120 giây, ≤ 80 ảnh, 0–120 giây ≤ 15 giây, 120–600 giây ≤ 25 giây", (seconds) => {
    const scenes = plan({ seconds, scenes: lifeSceneTarget({ seconds, version: 2 }), version: 2 });
    expect(scenes.length).toBeLessThanOrEqual(MAX_IMAGES);
    for (const sc of scenes) expect(sc.end - sc.start).toBeLessThanOrEqual(LIFE_SCENE_MAX_SECONDS + EPS);
    for (const sc of scenes.filter((x) => x.end <= 120 + EPS)) expect(sc.end - sc.start).toBeLessThanOrEqual(MAX_V1_SECONDS + EPS);
    for (const sc of scenes.filter((x) => x.start >= 120 - EPS && x.end <= 600 + EPS)) expect(sc.end - sc.start).toBeLessThanOrEqual(MAX_V2_MID_SECONDS + EPS);
    expect(scenes.at(-1)!.end).toBe(seconds);
  });

  it("đạo diễn chia dư cảnh (77 cảnh cho 5.760 giây) → chạm trần 80 thì giãn phần đuôi, không giãn đoạn 0–600 giây", () => {
    const scenes = plan({ seconds: 5760, scenes: 77, version: 2 });
    expect(scenes.length).toBeLessThanOrEqual(MAX_IMAGES);
    for (const sc of scenes.filter((x) => x.end <= 120 + EPS)) expect(sc.end - sc.start).toBeLessThanOrEqual(MAX_V1_SECONDS + EPS);
    for (const sc of scenes.filter((x) => x.start >= 120 - EPS && x.end <= 600 + EPS)) expect(sc.end - sc.start).toBeLessThanOrEqual(MAX_V2_MID_SECONDS + EPS);
    expect(scenes.at(-1)!.end).toBe(5760);
  });

  it("lifeSceneTarget: v1 = số cảnh cũ clamp(round(giây/75), 6, 80); v2 chừa chỗ cho ảnh nhịp dày", () => {
    for (const seconds of [300, 1500, 3600, 5760, 9000]) {
      expect(lifeSceneTarget({ seconds, version: 1 })).toBe(Math.min(80, Math.max(6, Math.round(seconds / 75))));
    }
    expect(lifeSceneTarget({ seconds: 600, version: 2 })).toBe(8);
    expect(lifeSceneTarget({ seconds: 3600, version: 2 })).toBeGreaterThan(lifeSceneTarget({ seconds: 1500, version: 2 }));
    expect(lifeSceneTarget({ seconds: 9000, version: 2 })).toBeLessThan(80);
  });

  it("densifyByPacing nhận bảng nhịp: v2 cắt khoảng 0–300 giây thành ảnh ≤ 15 giây rồi ≤ 25 giây", () => {
    const pieces = densifyByPacing({ start: 0, end: 300, closeUp: false }, LIFE_IMAGE_PACING[2]);
    for (const sc of pieces) expect(sc.end - sc.start).toBeLessThanOrEqual(MAX_V2_MID_SECONDS + EPS);
    expect(pieces.filter((sc) => sc.end <= 120 + EPS).every((sc) => sc.end - sc.start <= MAX_V1_SECONDS + EPS)).toBe(true);
    expect(pieces[0].start).toBe(0);
    expect(pieces.at(-1)!.end).toBe(300);
  });
});

describe("lifePacingVersion / lifePlanTag (AC-5) — video đang dựng dở không đổi nhịp", () => {
  const editTag = "-6210f0c7-hook-77bea775898b";
  const legacyTag = lifePlanTag({ version: 1, editTag });

  it("lifePlanTag mang phiên bản nhịp, tag cũ giữ đúng dạng đã lưu", () => {
    expect(legacyTag).toBe("director-v1-6210f0c7-hook-77bea775898b");
    expect(lifePlanTag({ version: 2, editTag })).toBe("director-v2-6210f0c7-hook-77bea775898b");
  });

  it("đã có tag kiểu cũ + có ảnh → v1", () => {
    expect(lifePacingVersion({ previousTag: legacyTag, legacyTag, hasImages: true })).toBe(1);
  });

  it("tag kiểu cũ nhưng chưa có ảnh nào → v2 (chưa vẽ gì để giữ)", () => {
    expect(lifePacingVersion({ previousTag: legacyTag, legacyTag, hasImages: false })).toBe(2);
  });

  it("chưa có tag (video mới) → v2, dù thư mục có ảnh lạc", () => {
    expect(lifePacingVersion({ previousTag: null, legacyTag, hasImages: false })).toBe(2);
    expect(lifePacingVersion({ previousTag: null, legacyTag, hasImages: true })).toBe(2);
  });

  it("tag đã là v2 → v2", () => {
    expect(lifePacingVersion({ previousTag: lifePlanTag({ version: 2, editTag }), legacyTag, hasImages: true })).toBe(2);
  });

  it("truyện sửa (tag v1 của bản khác) → v2, ảnh sẽ bị xoá theo cách đổi kế hoạch thật", () => {
    expect(lifePacingVersion({ previousTag: "director-v1-deadbeef", legacyTag, hasImages: true })).toBe(2);
  });
});

describe("directLifeStory", () => {
  it("gọi AI với job director", async () => {
    const generateJson = vi.fn(async () => ({ cast: [], places: [], scenes: [] }));
    const ai = { name: "fake", generateText: vi.fn(), generateJson } as unknown as TextProvider;
    await directLifeStory(ai, story, "look", 20);
    expect(generateJson).toHaveBeenCalledWith(expect.objectContaining({ job: "director" }));
  });
});
