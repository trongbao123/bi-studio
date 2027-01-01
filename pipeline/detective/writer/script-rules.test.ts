import { describe, expect, it } from "vitest";
import { buildVoicePlan } from "../script-plan";
import { joinSections, scriptProblems, sectionProblems, type ScriptSection } from "./script-rules";

const SECTION_COUNT = 50;
const SECTION_CHARS = 1350;

/** Mỗi câu một con số khác nhau để không bị tính là câu lặp. */
function bodyOf(section: number, extra = ""): string {
  const lines: string[] = [];
  while (lines.join("\n").length < SECTION_CHARS) {
    lines.push(`Ở đoạn ${section}, người canh cổng đếm tới bước chân thứ ${lines.length} rồi mới dám quay đầu nhìn lại.`);
  }

  return [...lines, extra].filter(Boolean).join("\n");
}

const goodScript = (): ScriptSection[] => Array.from({ length: SECTION_COUNT }, (_, index) => {
  const section = index + 1;
  const isFirst = section === 1;
  const greeting = isFirst ? "Đây là Trinh Thám Nửa Đêm. Mời bạn tắt bớt đèn." : "";
  const farewell = section === SECTION_COUNT ? "Bạn viết xuống phần bình luận nhé. Bạn bấm đăng ký kênh giúp tôi. Đây là Trinh Thám Nửa Đêm." : "";

  return { tieuDe: `ĐOẠN SỐ ${section}`, loi: bodyOf(section, greeting || farewell) };
});

function withSection(index: number, patch: Partial<ScriptSection>): ScriptSection[] {
  return goodScript().map((section, position) => position === index ? { ...section, ...patch } : section);
}

describe("luật kịch bản", () => {
  it("kịch bản đúng khuôn thì đạt và máy thu giọng đọc được", () => {
    const script = goodScript();
    const text = joinSections(script);

    expect(scriptProblems(script)).toEqual([]);
    expect(buildVoicePlan(text, {}).headings).toHaveLength(SECTION_COUNT);
  });

  it.each<[string, Partial<ScriptSection>, string]>([
    ["đoạn cụt", { loi: "Hết." }, "ngắn"],
    ["đoạn quá dài", { loi: bodyOf(1).repeat(2) }, "dài"],
    ["có dấu ngoặc kép", { loi: bodyOf(1, "Ông nói: “Đi ngay.”") }, "ký tự"],
    ["có tiêu đề lẫn trong lời", { loi: bodyOf(1, "# 9. LẠC ĐOẠN") }, "ký tự"],
    ["khoảng dừng quá lâu", { loi: bodyOf(1, "[DỪNG 8 GIÂY]") }, "DỪNG"],
    ["câu quá dài", { loi: bodyOf(1, `${"rất xa ".repeat(40)}.`) }, "câu"],
    ["nhận là án có thật", { loi: bodyOf(1, "Đây là vụ án có thật.") }, "có thật"],
    ["để sót câu tiếng Anh", { loi: bodyOf(1, "Ông kêu lên the hound was there.") }, "tiếng nước ngoài"],
    ["tiêu đề có dấu chấm đầu dòng", { tieuDe: "# 3. SAI" }, "tiêu đề"],
  ])("AC-3: %s", (_, patch, expected) => {
    const section = { ...goodScript()[2], ...patch };

    expect(sectionProblems(section, 3).join(" ")).toContain(expected);
  });

  it.each<[string, boolean]>([
    ["Đây là câu chuyện hoàn toàn có thật.", true],
    ["Đêm nay là một án có thật.", true],
    ["Vụ án này có thật.", true],
    ["Chuyện này có thật, xảy ra ở Luân Đôn.", true],
    ["Câu chuyện hư cấu, không phải vụ án có thật.", false],
    ["Đây không phải chuyện có thật, chỉ là tiểu thuyết.", false],
    ["Ông tin lời nguyền ấy là chuyện có thật sao?", false],
  ])("AC-3: nhận là chuyện thật: %s", (sentence, isClaim) => {
    const problems = sectionProblems({ tieuDe: "ĐOẠN", loi: bodyOf(3, sentence) }, 3);

    expect(problems.length > 0).toBe(isClaim);
  });

  it("AC-3: thiếu lời chào, lời mời hoặc thiếu đoạn", () => {
    expect(scriptProblems(withSection(0, { loi: bodyOf(1) })).join(" ")).toContain("lời chào");
    expect(scriptProblems(withSection(SECTION_COUNT - 1, { loi: bodyOf(SECTION_COUNT) })).join(" ")).toContain("đăng ký");
    expect(scriptProblems(goodScript().slice(0, 20)).join(" ")).toContain("đoạn");
  });

  it("AC-3: câu dài lặp nhiều lần", () => {
    const repeated = "Ngoài kia, tiếng hú ấy lại vang lên giữa đầm lầy tối mịt.";
    const script = goodScript().map((section, index) => index < 6 ? { ...section, loi: `${section.loi}\n${repeated}` } : section);

    expect(scriptProblems(script).join(" ")).toContain("lặp");
  });
});
