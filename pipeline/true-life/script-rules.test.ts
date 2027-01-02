import { describe, expect, it } from "vitest";
import { joinSections, partialProblems, scriptProblems, sectionProblems } from "./script-rules";

const section = (part: number) =>
  Array.from({ length: 17 }, (_, index) => `Chi tiết thứ ${index + 1} của phần ${part} được người trong cuộc kể lại rất rõ ràng cho phóng viên nghe.`).join(" ");
const script = (count = 36) => {
  const sections = Array.from({ length: count }, (_, index) => section(index + 1));
  sections[count - 1] += " Mời bạn bình luận và đăng ký kênh.";

  return sections;
};

describe("luật kịch bản chuyện thật", () => {
  it("AC-4: nhận kịch bản khoảng một tiếng, nối liền không tiêu đề", () => {
    const sections = script();

    expect(scriptProblems(sections)).toEqual([]);
    expect(joinSections(sections)).toBe(sections.join("\n\n"));
  });

  it.each([
    "Đây là chuyện có thật.",
    "Câu chuyện này phỏng theo lời kể của hàng xóm.",
    "Các nhân vật đều là hư cấu.",
    "# Phần một",
    "[DỪNG]",
  ])("AC-4: trả lại câu hoặc dấu bị cấm: %s", (line) => {
    expect(sectionProblems({ section: `${section(1)}\n${line}`, position: 2 })).not.toEqual([]);
  });

  it("AC-4: mở đầu không được chào hỏi", () => {
    expect(sectionProblems({ section: `Xin chào quý vị và các bạn. ${section(1)}`, position: 1 })).not.toEqual([]);
  });

  it("AC-4: không kể lại đoạn mở đầu ở phần sau", () => {
    const sections = script();
    const opening = sections[0].split(". ")[0];
    sections[10] += ` ${opening}.`;

    expect(partialProblems({ sections, isComplete: true })).not.toEqual([]);
  });

  it("AC-4: kết phải mời bình luận và đăng ký", () => {
    const sections = script();
    sections[sections.length - 1] = section(36);

    expect(scriptProblems(sections)).not.toEqual([]);
  });

  it("AC-4: quá ngắn hoặc quá dài đều bị trả lại", () => {
    expect(scriptProblems(script(20))).not.toEqual([]);
    expect(scriptProblems(script(45))).not.toEqual([]);
  });

  it("AC-4: đủ số phần nhưng đọc chưa tới một tiếng thì bị trả lại", () => {
    const charsPerSecond = 13.7;
    const short = script().map((text) => text.slice(0, 1_250));
    short[short.length - 1] = `${short[short.length - 1]} Mời bạn bình luận và đăng ký kênh.`;

    expect(joinSections(short).length / charsPerSecond).toBeLessThan(3_600);
    expect(scriptProblems(short).join(" ")).toContain("Cả tập dài");
  });
});
