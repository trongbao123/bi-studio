import { describe, expect, it } from "vitest";
import { toInsightSentence } from "./insight-sentence";

const REAL_REPORT = [
  "Video #10090 (kênh chuyen-doi) có CTR 3,2% thấp hơn mức chung của kênh. Người xem rời đi nhiều ở giây 120, ngay sau shot thứ 4.",
  "Nên đổi thumbnail và rút gọn phần mở đầu.",
].join("\n");

describe("toInsightSentence", () => {
  it("AC-3: bỏ tiền tố Video #… (kênh …), lấy đúng câu đầu và đổi CTR thành chữ thường dân", () => {
    expect(toInsightSentence(REAL_REPORT)).toBe("Có tỉ lệ bấm xem 3,2% thấp hơn mức chung của kênh.");
  });

  it("AC-3: tiền tố dạng 'Video #1 (kênh x):' có dấu hai chấm cũng bị bỏ", () => {
    expect(toInsightSentence("Video #10091 (kênh lich-su): Mở đầu giữ người xem tốt. Tiếp tục.")).toBe("Mở đầu giữ người xem tốt.");
  });

  it("AC-3: câu quá dài bị cắt ở dấu phẩy gần nhất và thêm dấu …", () => {
    const longSentence = `${"Người xem rời đi nhiều ở đoạn đầu, ".repeat(8)}rồi mới quay lại.`;
    const result = toInsightSentence(longSentence) ?? "";

    expect(result.length).toBeLessThanOrEqual(141);
    expect(result.endsWith("…")).toBe(true);
    expect(result).not.toContain(",…");
  });

  it("AC-3: rỗng hoặc chỉ khoảng trắng → null", () => {
    expect(toInsightSentence(null)).toBeNull();
    expect(toInsightSentence("  \n ")).toBeNull();
  });
});
