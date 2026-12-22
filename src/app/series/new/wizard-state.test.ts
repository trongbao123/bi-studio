import { describe, expect, it } from "vitest";
import { canContinue, estimatedMinutes, wizardDefaults } from "./wizard-state";

describe("AC-9 form tạo truyện 3 bước", () => {
  it("đổi kênh đổi số từ và thể loại mặc định", () => {
    expect(wizardDefaults("chuyen-doi")).toEqual({ words: 17000, genre: "chuyện đời" });
    expect(wizardDefaults("lich-su")).toEqual({ words: 7000, genre: "Lịch sử" });
  });

  it("Tiếp tục bị khoá ở bước ý tưởng khi dưới 10 ký tự, các bước sau luôn mở", () => {
    expect(canContinue(0, "ngắn quá")).toBe(false);
    expect(canContinue(0, "   chín ký   ")).toBe(false);
    expect(canContinue(0, "đủ mười ký tự rồi")).toBe(true);
    expect(canContinue(1, "")).toBe(true);
  });

  it("17.000 từ chuyện đời khoảng 1 giờ 30 (95 phút), lịch sử 7.000 từ khoảng 40 phút", () => {
    expect(estimatedMinutes(17000, "chuyen-doi")).toBe(95);
    expect(estimatedMinutes(7000, "lich-su")).toBe(40);
  });
});
