import { describe, expect, it } from "vitest";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { RivalNarration } from "./enums/RivalNarration.enum";
import { parseTimedVtt, type TimedReferenceCue } from "./life-reference";
import { classifyRivalOpening, measureRivalTranscript } from "./life-rival-measure";

const HOUR_SECONDS = 3600;

function cue(startSeconds: number, endSeconds: number, text: string): TimedReferenceCue {
  return { startSeconds, endSeconds, text };
}

describe("LIFE-RIVAL-FEED AC-1 đo phụ đề", () => {
  it("VTT auto-sub lặp dòng được khử lặp trước khi đo", () => {
    const vtt = [
      "WEBVTT", "",
      "00:00:01.000 --> 00:00:03.000", "Xin chào các bạn", "",
      "00:00:03.000 --> 00:00:03.010", "Xin chào các bạn", "",
      "00:00:03.010 --> 00:00:05.000", "Xin chào các bạn", "hôm nay trời đẹp", "",
    ].join("\n");
    const cues = parseTimedVtt(vtt);
    const measure = measureRivalTranscript({ cues, durationSeconds: 60 });

    expect(cues.map(item => item.text).join(" ")).toBe("Xin chào các bạn hôm nay trời đẹp");
    expect(measure.wordsTotal).toBe(8);
  });

  it("đếm từ, ngôi kể, gọi khán giả, chào kênh và CTA", () => {
    const cues = [
      cue(0, 10, "Tôi nhớ ngày tôi bị con trai đuổi khỏi nhà."),
      cue(20, 30, "Xin chào quý vị đã đến với kênh."),
      cue(200, 210, "Bà Lan nói với ông Hùng chuyện này, cô bác ạ."),
      cue(600, 610, "Hãy đăng ký kênh và bấm like nhé."),
      cue(3500, 3590, "Tôi kết thúc câu chuyện."),
    ];
    const measure = measureRivalTranscript({ cues, durationSeconds: HOUR_SECONDS });

    expect(measure.wordsTotal).toBe(42);
    expect(measure.wordsPerMinute).toBeCloseTo(0.7, 1);
    expect(measure.firstPersonEarly).toBe(2);
    expect(measure.thirdPersonEarly).toBe(0);
    expect(measure.firstPersonTotal).toBe(3);
    expect(measure.thirdPersonTotal).toBe(2);
    expect(measure.narration).toBe(RivalNarration.FIRST);
    expect(measure.quyViCount).toBe(1);
    expect(measure.coBacCount).toBe(1);
    expect(measure.greetingMinute).toBe(0.3);
    expect(measure.ctaMinutes).toEqual([10]);
  });

  it("ngôi ba khi 3 phút đầu toàn 'bà/ông <Tên>'", () => {
    const cues = [cue(0, 20, "Bà Hoa sống một mình. Ông Tư mất đã lâu, bà Hoa vẫn nhớ."), cue(40, 50, "Tôi nghe kể lại.")];
    const measure = measureRivalTranscript({ cues, durationSeconds: HOUR_SECONDS });

    expect(measure.thirdPersonEarly).toBe(3);
    expect(measure.narration).toBe(RivalNarration.THIRD);
  });

  it("phản ví dụ: 'ông bà ngoại' và 'tôi' trong từ khác không tính", () => {
    const cues = [cue(0, 20, "Ông bà ngoại tôi ở quê, tối nào cũng kể chuyện.")];
    const measure = measureRivalTranscript({ cues, durationSeconds: HOUR_SECONDS });

    expect(measure.thirdPersonEarly).toBe(0);
    expect(measure.firstPersonEarly).toBe(1);
  });
});

describe("LIFE-RIVAL-FEED AC-2 phân loại kiểu mở", () => {
  it("thoại gắt ở câu đầu -> RIVAL_QUOTE", () => {
    expect(classifyRivalOpening("\"Cút ngay khỏi nhà tôi!\" bà ta quát lên, tay chỉ ra cửa. Tôi lặng người.")).toBe(OpeningStyle.RIVAL_QUOTE);
    expect(classifyRivalOpening("Bà ta quát: Cút ngay khỏi nhà tôi. Tôi lặng người đứng đó.")).toBe(OpeningStyle.RIVAL_QUOTE);
  });

  it("lệnh gắt không ngoặc (phụ đề tự động) -> RIVAL_QUOTE; mô tả thường thì không", () => {
    expect(classifyRivalOpening("Bà ký ngay vào cái đơn này cho tôi. Đừng có giở thói hờn dỗi.")).toBe(OpeningStyle.RIVAL_QUOTE);
    expect(classifyRivalOpening("Bà bán hàng ở chợ từ năm mười tám tuổi.")).toBeNull();
  });

  it("chào kênh + câu hỏi dùng 'liệu' khi phụ đề không có dấu hỏi", () => {
    expect(classifyRivalOpening("Mến chào quý cô bác đang lắng nghe trên kênh. Cả đời gồng gánh nuôi con. Nhưng liệu tuổi già có được an hưởng?")).toBe(OpeningStyle.RIVAL_CHANNEL_QUESTION);
    expect(classifyRivalOpening("Mến chào quý cô bác đang lắng nghe trên kênh. Liệu có ai biết chuyện này.")).toBe(OpeningStyle.RIVAL_CHANNEL_QUESTION);
  });

  it("chào kênh + câu hỏi gọi khán giả -> RIVAL_CHANNEL_QUESTION", () => {
    const opening = "Xin chào quý vị đã đến với kênh. Mẹ chồng đuổi tôi ra khỏi nhà. Quý vị thử nghĩ xem, nếu là cô bác thì có nên nhịn không?";

    expect(classifyRivalOpening(opening)).toBe(OpeningStyle.RIVAL_CHANNEL_QUESTION);
  });

  it("phản ví dụ: chỉ chào kênh, hoặc chỉ câu hỏi, không phải kiểu chào kênh", () => {
    expect(classifyRivalOpening("Xin chào quý vị đã đến với kênh. Hôm nay là chuyện về một người mẹ.")).toBeNull();
    expect(classifyRivalOpening("Quý vị có nghĩ con cái nên nuôi cha mẹ không?")).toBeNull();
  });

  it("câu hỏi nằm quá xa đầu bài không tính là kiểu chào kênh", () => {
    const filler = "Chuyện kể rằng ngôi nhà ấy nằm cuối con ngõ nhỏ. ".repeat(14);
    const opening = `Xin chào quý vị đã đến với kênh. ${filler}Quý vị nghĩ sao, cô bác ơi?`;

    expect(classifyRivalOpening(opening)).not.toBe(OpeningStyle.RIVAL_CHANNEL_QUESTION);
  });

  it("tóm việc sốc rồi 'mọi chuyện bắt đầu' -> RIVAL_SHOCK_SUMMARY", () => {
    expect(classifyRivalOpening("Một người mẹ bị con dâu đổi khóa căn hộ bảy tỷ. Vậy điều gì đã xảy ra? Mọi chuyện bắt đầu từ ngày bà về quê.")).toBe(OpeningStyle.RIVAL_SHOCK_SUMMARY);
    expect(classifyRivalOpening("Ông Tư bán nhà chia cho con. Mọi chuyện bắt đầu từ một buổi chiều mưa.")).toBe(OpeningStyle.RIVAL_SHOCK_SUMMARY);
  });

  it("suy ngẫm tuổi già rồi mời nghe -> RIVAL_REFLECTION", () => {
    expect(classifyRivalOpening("Tuổi già, thứ người ta sợ nhất không phải cái chết mà là cô đơn. Mời quý vị cùng lắng nghe câu chuyện của bà Lan.")).toBe(OpeningStyle.RIVAL_REFLECTION);
  });

  it("không khớp kiểu nào -> null", () => {
    expect(classifyRivalOpening("Hôm đó trời mưa rất to và tôi ngồi một mình ngoài hiên.")).toBeNull();
  });
});
