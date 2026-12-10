import { describe, expect, it } from "vitest";
import type { DirectorShot, Edl } from "./edl";
import { qcWindowKey, worthCaching, type QcWindowKeyInput } from "./qc-cache";

const shot = (id: string, start: number, end: number): DirectorShot => ({ id, start, end, kind: "art" } as DirectorShot);
const edlShot = (shotId: string, zoomTo: number): Edl["shots"][number] => ({
  shotId, emotion: "neutral", pace: "steady", camera: { move: "hold", zoomFrom: 1, zoomTo }, transitionIn: { type: "cut", seconds: 0 }, grade: "neutral", emphasis: [],
} as unknown as Edl["shots"][number]);
const edl = (zoomB = 1): Edl => ({ version: 1, shots: [edlShot("a", 1), edlShot("b", zoomB)], music: [], sfx: [], coldOpen: { shotIds: [], seconds: 0 }, notes: "" });

const base: QcWindowKeyInput = {
  videoId: 7, window: { from: 0, to: 100 }, context: "ctx", edl: edl(), shots: [shot("a", 0, 100), shot("b", 100, 200)],
  cues: [{ start: 10, end: 20, text: "xin chào" }, { start: 150, end: 160, text: "tạm biệt" }], coldSeconds: 0,
};

describe("qcWindowKey", () => {
  it("ổn định khi gọi lại cùng đầu vào", () => {
    expect(qcWindowKey(base)).toBe(qcWindowKey({ ...base }));
  });

  it("vá shot ở cửa sổ khác không đổi khoá cửa sổ này", () => {
    expect(qcWindowKey({ ...base, edl: edl(1.5) })).toBe(qcWindowKey(base));
  });

  it("vá shot trong cửa sổ thì khoá đổi", () => {
    const second = { ...base, window: { from: 100, to: 200 } };
    expect(qcWindowKey({ ...second, edl: edl(1.5) })).not.toBe(qcWindowKey(second));
  });

  it("đổi tiêu chí/ngưỡng (context) hoặc cửa sổ thì khoá đổi", () => {
    expect(qcWindowKey({ ...base, context: "ctx2" })).not.toBe(qcWindowKey(base));
    expect(qcWindowKey({ ...base, window: { from: 0, to: 90 } })).not.toBe(qcWindowKey(base));
  });

  it("shot vẽ lại ảnh làm đổi khoá dù EDL không đổi", () => {
    expect(qcWindowKey({ ...base, media: new Map([["a", "sha-1"]]) })).not.toBe(qcWindowKey(base));
    expect(qcWindowKey({ ...base, media: new Map([["b", "sha-1"]]) })).toBe(qcWindowKey(base));
  });

  it("hash nội dung khác (vẽ lại 2 lần liên tiếp) → khoá khác; đổi tiếng → khoá khác", () => {
    expect(qcWindowKey({ ...base, media: new Map([["a", "sha-1"]]) })).not.toBe(qcWindowKey({ ...base, media: new Map([["a", "sha-2"]]) }));
    expect(qcWindowKey({ ...base, audio: "v1" })).not.toBe(qcWindowKey({ ...base, audio: "v2" }));
  });

  it("cold open dịch mốc: cửa sổ trùng cold open chỉ gồm shot theo giây narration", () => {
    const k = qcWindowKey({ ...base, coldSeconds: 20, window: { from: 20, to: 120 } });
    expect(k).toBe(qcWindowKey({ ...base, coldSeconds: 20, window: { from: 20, to: 120 } }));
    expect(k).not.toBe(qcWindowKey({ ...base, window: { from: 20, to: 120 } }));
  });
});

describe("worthCaching", () => {
  const scores = { pacing: 80 } as never;
  it("không lưu kết quả rỗng điểm hoặc có lỗi visualMatch", () => {
    expect(worthCaching({ scores: { pacing: null } as never, issues: [] })).toBe(false);
    expect(worthCaching({ scores, issues: [{ criterion: "visualMatch" } as never] })).toBe(false);
    expect(worthCaching({ scores, issues: [] })).toBe(true);
  });
});
