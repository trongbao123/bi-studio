import { describe, expect, it } from "vitest";
import { blockActNumbers } from "./held-acts";
import { splitBlocks } from "./held-blocks";

describe("blockActNumbers (AC-10: chia hồi theo dữ liệu hồi của trang)", () => {
  it("AC-10: 100 khối cùng độ dài rơi vào năm hồi theo tỷ lệ 20/17/9/34/20", () => {
    const content = Array.from({ length: 100 }, () => "một hai ba bốn").join("\n\n");

    const acts = blockActNumbers(splitBlocks(content));
    const countOf = (act: number): number => acts.filter((value) => value === act).length;

    expect([1, 2, 3, 4, 5].map(countOf)).toEqual([20, 17, 9, 34, 20]);
    expect(acts[0]).toBe(1);
    expect(acts[99]).toBe(5);
  });

  it("AC-10: số hồi không giảm theo thứ tự khối; không có khối thì rỗng", () => {
    const acts = blockActNumbers(splitBlocks("a\n\nb b b b b b\n\nc\n\nd d\n\ne"));

    expect(acts).toEqual([...acts].sort((left, right) => left - right));
    expect(blockActNumbers([])).toEqual([]);
  });
});
