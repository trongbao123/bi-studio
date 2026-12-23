import { LIFE_WORDS_PER_MINUTE } from "./constants/listen-speed.constant";
import { describe, expect, it } from "vitest";
import { LIFE_PART_WORDS, LIFE_TARGET_WORDS, lifeContinueTask, lifeEnding, lifeIsFinalPart } from "./life";

describe("truyện chuyện đời ~1 tiếng", () => {
  it("mục tiêu ~1 tiếng 30 ở tốc độ đọc của kênh", () => expect(LIFE_TARGET_WORDS / LIFE_WORDS_PER_MINUTE).toBeGreaterThan(90));

  it("các lượt giữa chưa kết, lượt kết khi phần còn thiếu vừa một lượt", () => {
    expect(lifeIsFinalPart(3000)).toBe(false);
    expect(lifeIsFinalPart(6000)).toBe(false);
    expect(lifeIsFinalPart(LIFE_TARGET_WORDS - LIFE_PART_WORDS)).toBe(true);
  });

  it("lượt kết luôn đủ dài: truyện tối thiểu vẫn ≥ 85 phút", () => {
    // Lượt kết sớm nhất bắt đầu khi còn thiếu LIFE_PART_WORDS × 1,4; lượt kết viết tối thiểu LIFE_PART_WORDS.
    const earliestFinal = LIFE_TARGET_WORDS - LIFE_PART_WORDS * 1.4;
    expect(lifeIsFinalPart(Math.ceil(earliestFinal))).toBe(true);
    expect((earliestFinal + LIFE_PART_WORDS) / LIFE_WORDS_PER_MINUTE).toBeGreaterThan(85);
  });

  it("lượt giữa dặn chưa kết; lượt cuối dặn kết trọn vẹn", () => {
    expect(lifeContinueTask(3000)).toContain("[life.continue_middle]");
    expect(lifeContinueTask(LIFE_TARGET_WORDS - LIFE_PART_WORDS)).toContain("[life.continue_final]");
    expect(lifeContinueTask(LIFE_TARGET_WORDS - 500)).toContain(String(LIFE_PART_WORDS));
  });
});

describe("không rập khuôn giữa các truyện", () => {
  it("truyện kế nhau không cùng kiểu kết", () => {
    for (let n = 1; n < 20; n++) expect(lifeEnding(n)).not.toBe(lifeEnding(n + 1));
  });
});
