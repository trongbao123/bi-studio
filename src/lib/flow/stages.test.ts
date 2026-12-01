import { describe, expect, it } from "vitest";
import { CARD_HEIGHT, CARD_WIDTH, DEFAULT_POSITIONS, DEFAULT_POSITIONS_H, STAGES, MAIN_ORDER } from "./layout";
import { stageRects } from "./stages";

describe("giai đoạn", () => {
  it("phủ đúng mỗi thẻ một lần", () => {
    expect(STAGES.flatMap((s) => s.cards).sort()).toEqual([...MAIN_ORDER].sort());
  });

  it("dọc: dải xếp từ trên xuống, không chồng nhau, ôm trọn thẻ của mình", () => {
    const rects = stageRects(DEFAULT_POSITIONS, "v");
    rects.slice(1).forEach((r, i) => expect(r.y).toBeGreaterThanOrEqual(rects[i].y + rects[i].h));
    for (const s of STAGES) {
      const r = rects.find((x) => x.id === s.id)!;
      for (const id of s.cards) {
        const p = DEFAULT_POSITIONS[id];
        expect(p.x).toBeGreaterThanOrEqual(r.x);
        expect(p.x + CARD_WIDTH).toBeLessThanOrEqual(r.x + r.w);
        expect(p.y).toBeGreaterThanOrEqual(r.y);
        expect(p.y + CARD_HEIGHT).toBeLessThanOrEqual(r.y + r.h);
      }
    }
  });

  it("ngang: dải xếp từ trái sang phải, không chồng nhau, ôm trọn thẻ của mình", () => {
    const rects = stageRects(DEFAULT_POSITIONS_H, "h");
    rects.slice(1).forEach((r, i) => expect(r.x).toBeGreaterThanOrEqual(rects[i].x + rects[i].w));
    for (const s of STAGES) {
      const r = rects.find((x) => x.id === s.id)!;
      for (const id of s.cards) {
        const p = DEFAULT_POSITIONS_H[id];
        expect(p.x).toBeGreaterThanOrEqual(r.x);
        expect(p.x + CARD_WIDTH).toBeLessThanOrEqual(r.x + r.w);
        expect(p.y).toBeGreaterThanOrEqual(r.y);
        expect(p.y + CARD_HEIGHT).toBeLessThanOrEqual(r.y + r.h);
      }
    }
  });
});
