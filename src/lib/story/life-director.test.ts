import { describe, expect, it } from "vitest";
import type { Cue } from "@/../pipeline/text";
import { composeLifePrompt, densifyOpening, LIFE_OPENING_DENSE_SECONDS, LIFE_OPENING_IMAGE_SECONDS, LIFE_SCENE_MAX_SECONDS, lifeDirectorPrompt, lifeScenesFromDirection, type LifeDirection } from "./life-director";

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

  it("densifyOpening: khoảng ngắn hoặc nằm sau mốc không đổi; dư sau mốc quá ngắn thì nuốt vào nhịp dày", () => {
    const base = { closeUp: false };
    expect(densifyOpening({ start: 0, end: 14, ...base })).toHaveLength(1);
    expect(densifyOpening({ start: 130, end: 400, ...base })).toHaveLength(1);
    const tail = densifyOpening({ start: 0, end: 125, ...base });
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
