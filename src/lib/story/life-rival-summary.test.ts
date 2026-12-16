import { describe, expect, it } from "vitest";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { RivalNarration } from "./enums/RivalNarration.enum";
import { summarizeRivals } from "./life-rival-summary";

describe("LIFE-RIVAL-FEED AC-7 thống kê trang Đối thủ", () => {
  it("tỉ lệ ngôi ba, trung vị phút và kiểu mở phổ biến", () => {
    const summary = summarizeRivals([
      { minutes: 80, narration: RivalNarration.THIRD, openingStyle: OpeningStyle.RIVAL_QUOTE },
      { minutes: 120, narration: RivalNarration.FIRST, openingStyle: OpeningStyle.RIVAL_QUOTE },
      { minutes: 90, narration: RivalNarration.THIRD, openingStyle: null },
      { minutes: 100, narration: RivalNarration.THIRD, openingStyle: OpeningStyle.RIVAL_REFLECTION },
    ]);

    expect(summary).toEqual({ count: 4, thirdPersonRatio: 0.75, medianMinutes: 95, commonOpening: OpeningStyle.RIVAL_QUOTE });
  });

  it("danh sách rỗng không chia cho 0", () => {
    expect(summarizeRivals([])).toEqual({ count: 0, thirdPersonRatio: 0, medianMinutes: 0, commonOpening: null });
  });
});
