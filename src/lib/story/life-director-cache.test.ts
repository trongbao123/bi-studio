import { describe, expect, it } from "vitest";
import { directionForStory, directorCacheName, hookHash, legacyHookHash, remapDirection, storyForHookHash } from "./life-director-cache";
import type { LifeDirection } from "./life-director";

const lines = Array.from({ length: 10 }, (_, i) => `Câu số ${i} xảy ra ở đây.`);
const scene = (n: number, from: number, to: number): LifeDirection["scenes"][number] => ({ from, to, place: `P${n}`, characters: [], shot: `shot${n}`, closeUp: `c${n}`, hero: true });
const direction: LifeDirection = { cast: [], places: [], scenes: [scene(0, 0, 3), scene(1, 4, 6), scene(2, 7, 9)] };
const base = lines.join(" ");
// Câu mở: kéo câu số 8 lên đầu.
const hooked = [lines[8], ...lines.filter((_, i) => i !== 8)].join(" ");

describe("remapDirection", () => {
  it("cùng truyện thì dùng nguyên, không đổi", () => {
    expect(directionForStory({ story: base, direction }, base)).toBe(direction);
  });

  it("câu mở đổi: phủ kín đúng thứ tự, câu mở nhập vào cảnh đầu, cảnh giữ nguyên thông tin", () => {
    const out = remapDirection(direction, base, hooked)!;
    expect(out.scenes.map((s) => s.place)).toEqual(["P0", "P1", "P2"]);
    expect(out.scenes[0].from).toBe(0);
    expect(out.scenes.at(-1)!.to).toBe(9);
    out.scenes.slice(1).forEach((s, i) => expect(s.from).toBe(out.scenes[i].to + 1));
    // Câu mở không khớp câu nào ở vị trí đầu → nhập vào cảnh đầu (P0): cảnh P0 dài thêm 1 câu, cảnh P2 mất câu 8.
    expect(out.scenes[0]).toMatchObject({ place: "P0", from: 0, to: 4 });
    expect(out.scenes[2]).toMatchObject({ place: "P2", from: 8, to: 9 });
  });

  it("dưới ngưỡng khớp thì trả null để AI đạo diễn lại", () => {
    const other = Array.from({ length: 10 }, (_, i) => `Chuyện khác hẳn số ${i} ở nơi khác.`).join(" ");
    expect(remapDirection(direction, base, other)).toBeNull();
  });
});

describe("khoá cache cũ", () => {
  it("nhận hậu tố hook và truy lại chuỗi truyện cũ theo hash", () => {
    const hash = hookHash(hooked);
    expect(legacyHookHash(`render_cache:.render/video-1/life-director-b3feed9d-hook-${hash}.json`, "-b3feed9d")).toBe(hash);
    expect(legacyHookHash("life-director-b3feed9d.json", "-b3feed9d")).toBeNull();
    expect(storyForHookHash([base, hooked], hash)).toBe(hooked);
    expect(storyForHookHash([base], hash)).toBeNull();
  });

  it("khoá mới không chứa hash hook", () => {
    expect(directorCacheName("-b3feed9d")).toBe("life-director-v2-b3feed9d.json");
  });
});
