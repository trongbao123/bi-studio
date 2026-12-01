import { describe, expect, it } from "vitest";
import { clampLifeThumbText, LIFE_THUMB_MAX_CHARS, LIFE_THUMB_MAX_WORDS, LIFE_THUMB_STYLE, lifeThumbPrompts, thumbRepeatsTitle } from "./life-thumb";
import { THUMB_IDS } from "../../../pipeline/thumb-plan";

describe("chữ thumbnail ≤ 4 từ, ≤ 16 ký tự", () => {
  it("ép về IN HOA, bỏ từ thừa ở cuối", () => {
    expect(clampLifeThumbText("con dâu đuổi mẹ chồng ra khỏi nhà")).toBe("CON DÂU ĐUỔI MẸ");
  });
  it("vượt 16 ký tự thì bỏ bớt từ cuối", () => {
    const out = clampLifeThumbText("Chồng giấu vợ ba mươi năm trời");
    expect(out.length).toBeLessThanOrEqual(LIFE_THUMB_MAX_CHARS);
    expect(out.split(" ").length).toBeLessThanOrEqual(LIFE_THUMB_MAX_WORDS);
    expect(out).toBe("CHỒNG GIẤU VỢ BA");
  });
  it("chữ đã đúng luật giữ nguyên; bỏ dấu ngoặc / chấm", () => {
    expect(clampLifeThumbText('"Mẹ bán nhà."')).toBe("MẸ BÁN NHÀ");
  });
  it("một từ dài quá 16 ký tự vẫn giữ (không cắt giữa từ)", () => {
    expect(clampLifeThumbText("Nghiêmtrọngquámức!!")).toBe("NGHIÊMTRỌNGQUÁMỨC!!");
  });
});

describe("chữ thumbnail không lặp ý tiêu đề", () => {
  const title = "Mẹ 62 Tuổi Bị Con Dâu Đuổi Khỏi Nhà Giữa Đêm, Bàng Hoàng";
  it("lặp phần lớn từ tiêu đề → true", () => expect(thumbRepeatsTitle("CON DÂU ĐUỔI MẸ", title)).toBe(true));
  it("nói mặt khác của chuyện → false", () => expect(thumbRepeatsTitle("3 CON IM LẶNG", title)).toBe(false));
});

describe("3 phương án khung hình", () => {
  it("a đối đầu cả hai người, b cận mặt cầm đồ vật, c mặt kẻ sai sững sờ không lộ", () => {
    expect(LIFE_THUMB_STYLE.a).toMatch(/BOTH clearly visible/);
    expect(LIFE_THUMB_STYLE.a).toMatch(/pointing/);
    expect(LIFE_THUMB_STYLE.b).toMatch(/50%/);
    expect(LIFE_THUMB_STYLE.b).toMatch(/key object/);
    expect(LIFE_THUMB_STYLE.c).toMatch(/wrongdoer/);
    expect(LIFE_THUMB_STYLE.c).toMatch(/NO reveal/);
    expect(Object.keys(LIFE_THUMB_STYLE).sort()).toEqual([...THUMB_IDS]);
  });

  it("prompt theo phương án; thiếu thì dùng prompt chính", () => {
    expect(lifeThumbPrompts({ thumbnailPrompt: "B", thumbnailPromptConfront: "A", thumbnailPromptReversal: "C" })).toEqual({ a: "A", b: "B", c: "C" });
    expect(lifeThumbPrompts({ thumbnailPrompt: "B" })).toEqual({ a: "B", b: "B", c: "B" });
  });
});
