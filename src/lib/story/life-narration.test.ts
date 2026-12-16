import { describe, expect, it } from "vitest";
import { lifeNarrationIssues, measureLifeNarration } from "./life-narration";

const DASH_LINE = "— Mẹ hỏi có được không.";
const NARRATED = "Bà Nguyệt đặt đôi đũa xuống, nhìn ra khoảng sân ướt mưa và nghĩ về những năm tháng đã qua.";

/** Đoạn chiêm nghiệm cuối dài chừng 160 từ, không phải thoại. */
const REFLECTION = Array.from({ length: 160 }, (_, index) => `từ${index}`).join(" ");

/** Bản dài đủ để cổng áp dụng: nhiều đoạn dẫn kể rồi đoạn chiêm nghiệm cuối. */
function story(body: string[], ending = REFLECTION): string {
  const filler = Array.from({ length: 80 }, () => NARRATED.repeat(2));

  return [...filler, ...body, ending].join("\n\n");
}

describe("LIFE-NARRATION đo giọng kể", () => {
  it("tính tỉ lệ đoạn thoại và chuỗi thoại liền dài nhất; thoại gạch đầu dòng hoặc mở ngoặc tính, lời dẫn kèm thoại trong đoạn thì không", () => {
    const paras = [DASH_LINE, "— Mẹ nghi con?", "“Con không dám.”", NARRATED, `Bà Nguyệt nói bình thản trước mặt Minh: “Căn nhà này tôi sẽ bán.”`, DASH_LINE];
    const measure = measureLifeNarration(paras);

    expect(measure).toEqual({ paragraphCount: 6, dialogueCount: 4, dialogueRatio: 4 / 6, longestDialogueRun: 3 });
  });

  it("văn rỗng không chia cho 0", () => {
    expect(measureLifeNarration([])).toEqual({ paragraphCount: 0, dialogueCount: 0, dialogueRatio: 0, longestDialogueRun: 0 });
  });
});

describe("LIFE-NARRATION cổng giọng kể", () => {
  it("truyện lời dẫn là chính, thoại thưa, có đoạn chiêm nghiệm cuối → không có lỗi", () => {
    const paras = story([DASH_LINE, NARRATED, "— Con không dám.", NARRATED]).split("\n\n");

    expect(lifeNarrationIssues(paras)).toEqual([]);
  });

  it("thoại quá 25% số đoạn → một lỗi nêu tỉ lệ", () => {
    const dialogue = Array.from({ length: 60 }, (_, index) => (index % 3 === 2 ? NARRATED : DASH_LINE));
    const paras = story(dialogue).split("\n\n");
    const issues = lifeNarrationIssues(paras);

    expect(issues.some(issue => issue.includes("%"))).toBe(true);
  });

  it("chuỗi quá 3 đoạn thoại liền → lỗi chỉ đúng khoảng đoạn", () => {
    const paras = story([DASH_LINE, DASH_LINE, DASH_LINE, DASH_LINE, DASH_LINE, NARRATED]).split("\n\n");
    const first = paras.indexOf(DASH_LINE);
    const issues = lifeNarrationIssues(paras);

    expect(issues.some(issue => issue.includes(`${first}–${first + 4}`))).toBe(true);
  });

  it("đúng 3 đoạn thoại liền vẫn được", () => {
    const paras = story([DASH_LINE, DASH_LINE, DASH_LINE, NARRATED]).split("\n\n");

    expect(lifeNarrationIssues(paras)).toEqual([]);
  });

  it("kết truyện lửng bằng chi tiết ngắn hoặc bằng thoại → lỗi thiếu đoạn chiêm nghiệm", () => {
    const short = story([NARRATED], "Bà nhắm mắt ngủ.").split("\n\n");
    const spoken = story([NARRATED], DASH_LINE).split("\n\n");

    expect(lifeNarrationIssues(short).some(issue => issue.includes("chiêm nghiệm"))).toBe(true);
    expect(lifeNarrationIssues(spoken).some(issue => issue.includes("chiêm nghiệm"))).toBe(true);
  });

  it("bản ngắn dưới ngưỡng độ dài không bị chấm giọng kể", () => {
    expect(lifeNarrationIssues([DASH_LINE, DASH_LINE, DASH_LINE, DASH_LINE, "Bà nhắm mắt."])).toEqual([]);
  });
});
