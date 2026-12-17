import { describe, expect, it } from "vitest";
import { lifeEmotionIssues, lifeNarrationIssues, measureLifeEmotion, measureLifeNarration } from "./life-narration";

const DASH_LINE = "— Mẹ hỏi có được không.";
const NARRATED = "Bà Nguyệt đặt đôi đũa xuống, nhìn ra khoảng sân ướt mưa và nghĩ về những năm tháng đã qua.";

/** Đoạn chiêm nghiệm cuối dài chừng 160 từ, không phải thoại. */
const REFLECTION = Array.from({ length: 160 }, (_, index) => `từ${index}`).join(" ");

/** Đoạn dẫn kiểu radio: gọi tên cảm xúc, hỏi quý cô bác, móc câu. */
const RADIO = [
  "Bà Nguyệt đau lòng đến nghẹn ngào, tủi nhục vì đứa con trai bạc tình. Quý cô bác nghĩ xem, có ai nuốt nổi uất ức ấy không? Có ai chịu được không?",
  "Cô Vy trơ trẽn nói câu cay nghiệt, bà chết lặng, nước mắt chực trào. Quý vị có thấy phẫn nộ không? Mẹ già thì đáng bị đối xử vậy sao?",
  "Ông Hùng độc ác đuổi mẹ ra cửa, bà run rẩy xách túi bước đi. Nào ngờ, chuyện chưa dừng ở đó. Các bác đoán xem, ai sẽ cứu bà? Ai đứng ra?",
  "Xót xa thay phận người mẹ, đau đớn không nói nên lời. Ai ngờ cái giá phải trả lại đến nhanh như vậy. Vì sao anh ta lại làm thế? Lòng người đâu rồi?",
  "Tàn nhẫn đến thế là cùng, bà sững sờ đứng nhìn. Các bác nghĩ bà nên nhịn hay đòi lại? Con cái bất hiếu thì phải làm sao? Nhà cửa ai giữ?",
  "Quả báo đến đúng lúc, kẻ vô ơn bàng hoàng tái mặt. Quý cô bác thấy hả dạ chưa? Đã đủ chưa? Hay còn nhẹ quá?",
];

/** Bản dài đủ để cổng áp dụng: nhiều đoạn dẫn kể, vài đoạn dẫn kiểu radio rồi đoạn chiêm nghiệm cuối. */
function story(body: string[], ending = REFLECTION): string {
  const filler = Array.from({ length: 50 }, () => NARRATED.repeat(2));

  return [...filler, ...RADIO, ...body, ending].join("\n\n");
}

/** Truyện đủ dài, lời dẫn phẳng, không cảm xúc, không câu hỏi, không móc câu, không nói với khán giả. */
function flatStory(): string[] {
  const flat = Array.from({ length: 60 }, () => NARRATED.repeat(2));

  return [...flat, REFLECTION];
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

describe("LIFE-EMOTION đo cảm xúc, câu hỏi, móc câu, lời nói với khán giả", () => {
  /** Đoạn mẫu có đúng: 2 từ cảm xúc, 2 câu hỏi, 1 móc câu, 1 lần gọi khán giả. */
  const SAMPLE = "Bà đau lòng và phẫn nộ. Quý cô bác nghĩ sao? Vì sao? Nào ngờ bà thận trọng.";

  /** Đệm bằng chữ trung tính cho đủ đúng 1000 từ để mật độ trên 1000 từ bằng số đếm. */
  function thousandWords(sample: string): string[] {
    const used = sample.split(/\s+/u).length;

    return [sample, Array.from({ length: 1000 - used }, () => "lời").join(" ")];
  }

  it("AC-1 mật độ trên 1000 từ bằng đúng số lần xuất hiện; từ nhiều chữ chỉ tính một lần", () => {
    const measure = measureLifeEmotion(thousandWords(SAMPLE));

    expect(measure).toEqual({ wordCount: 1000, emotionPer1000: 2, questionPer1000: 2, hookPer1000: 1, addressPer1000: 1 });
  });

  it("AC-2 khớp tiếng Việt có dấu đúng ranh giới chữ: 'thận' không tính là 'hận', 'tức là' không tính là tức giận", () => {
    const flat = measureLifeEmotion(thousandWords("Bà thận trọng, tức là bà chờ."));
    const angry = measureLifeEmotion(thousandWords("Anh ta tức giận, hận bà, khóc."));

    expect(flat.emotionPer1000).toBe(0);
    expect(angry.emotionPer1000).toBe(3);
  });

  it("AC-3 truyện dài lời dẫn phẳng → đủ bốn lỗi, mỗi lỗi nêu mật độ đo được và ngưỡng", () => {
    const issues = lifeEmotionIssues(flatStory());

    expect(issues).toHaveLength(4);
    expect(issues.some(issue => issue.includes("cảm xúc") && issue.includes("0,0"))).toBe(true);
    expect(issues.some(issue => issue.includes("câu hỏi"))).toBe(true);
    expect(issues.some(issue => issue.includes("móc câu"))).toBe(true);
    expect(issues.some(issue => issue.includes("quý cô bác"))).toBe(true);
  });

  it("AC-3 truyện lời dẫn kiểu radio không có lỗi cảm xúc", () => {
    expect(lifeEmotionIssues(story([NARRATED]).split("\n\n"))).toEqual([]);
  });

  it("AC-4 truyện ngắn dưới ngưỡng độ dài không bị chấm cảm xúc", () => {
    expect(lifeEmotionIssues([NARRATED, "Bà nhắm mắt."])).toEqual([]);
  });

  it("AC-5 cổng giọng kể có sẵn gộp lỗi cảm xúc để Doctor sửa trong vòng sẵn có", () => {
    const issues = lifeNarrationIssues(flatStory());

    expect(issues.filter(issue => issue.includes("mật độ"))).toHaveLength(4);
  });
});
