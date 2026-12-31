import { describe, expect, it } from "vitest";
import { buildVoicePlan, isSpeechClip, spokenText, unreadableWords } from "./script-plan";
import { spokenNumber } from "./spoken-number";

const NAMES = { Wallace: "Oa-lít", Menlove: "Men-lớp", "P. D. James": "Pi Đi Giêm", James: "Giêm" };

const SCRIPT = `# 1. CON ĐƯỜNG KHÔNG TỒN TẠI
Tối hai mươi tháng Một năm 1931, ở một thành phố cảng nước Anh, có người gọi điện.
Ngắn.
Không ai biết.

# 2. MỜI BẠN PHÁN QUYẾT
Bạn chọn ai trong ba người vừa kể ở trên, và vì sao lại là người đó?
[DỪNG 15 GIÂY]
Wallace, hay một người thứ ba?`;

describe("spokenNumber", () => {
  it.each([
    [0, "không"],
    [15, "mười lăm"],
    [21, "hai mươi mốt"],
    [105, "một trăm lẻ năm"],
    [1931, "một nghìn chín trăm ba mươi mốt"],
    [2001, "hai nghìn không trăm lẻ một"],
    [2000, "hai nghìn"],
    [135_000, "một trăm ba mươi lăm nghìn"],
    [1_000_050, "một triệu không trăm năm mươi"],
  ])("đọc %i", (value, words) => {
    expect(spokenNumber(value)).toBe(words);
  });

  it("từ chối số âm và số lẻ", () => {
    expect(() => spokenNumber(-1)).toThrow(RangeError);
    expect(() => spokenNumber(1.5)).toThrow(RangeError);
  });
});

describe("spokenText", () => {
  it("ưu tiên tên dài và không đụng chữ nằm trong từ khác", () => {
    expect(spokenText("P. D. James gặp James và Wallaces", NAMES)).toBe("Pi Đi Giêm gặp Giêm và Wallaces");
  });

  it("đọc số có dấu chấm ngăn nghìn", () => {
    expect(spokenText("2.000 bảng", {})).toBe("hai nghìn bảng");
  });
});

describe("unreadableWords", () => {
  it("chỉ báo từ nước ngoài chưa có cách đọc", () => {
    expect(unreadableWords("Wallace hỏi đường nghiêng ở Liverpool, quyển sổ của Liverpool", NAMES)).toEqual(["Liverpool"]);
  });
});

describe("buildVoicePlan", () => {
  it("giữ đủ mọi câu, đúng thứ tự, đúng khoảng dừng", () => {
    const plan = buildVoicePlan(SCRIPT, NAMES);
    const speech = plan.clips.filter(isSpeechClip);
    const words = speech.map((clip) => clip.text).join(" ");

    expect(plan.headings).toEqual(["CON ĐƯỜNG KHÔNG TỒN TẠI", "MỜI BẠN PHÁN QUYẾT"]);
    expect(words).toBe(SCRIPT.split("\n").filter((line) => line && !/^[#[]/.test(line)).join(" "));
    expect(plan.clips.map((clip) => clip.id)).toEqual(["000", "001", "002", "003"]);
    expect(plan.clips[2]).toEqual({ id: "002", section: 2, pauseSeconds: 15 });
  });

  it("gộp câu cụt cuối đoạn vào khúc trước", () => {
    const [first] = buildVoicePlan(SCRIPT, NAMES).clips.filter(isSpeechClip);
    expect(first.text).toContain("Ngắn. Không ai biết.");
  });

  it("nhận xuống dòng kiểu Windows", () => {
    expect(buildVoicePlan(SCRIPT.replaceAll("\n", "\r\n"), NAMES)).toEqual(buildVoicePlan(SCRIPT, NAMES));
  });

  it("từ chối kịch bản sai khuôn", () => {
    expect(() => buildVoicePlan("", {})).toThrow("Kịch bản trống");
    expect(() => buildVoicePlan("Không có tiêu đề", {})).toThrow("TIÊU ĐỀ");
    expect(() => buildVoicePlan("# 1. RỖNG\n\n# 2. CÓ\nMột câu.", {})).toThrow("RỖNG");
  });
});
