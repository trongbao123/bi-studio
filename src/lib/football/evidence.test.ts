import { describe, expect, it } from "vitest";
import { SentenceKind } from "./enums/SentenceKind.enum";
import { SentenceState } from "./enums/SentenceState.enum";
import { judgeSentence, type SentenceVerdict } from "./evidence";
import { hedgePrefix, sentenceSpans } from "./script-patch";

const SOURCES = [
  {
    id: "b1",
    text: "VnExpress, đăng 21:30 ngày 22/12: Câu lạc bộ Sông Xanh thắng Đá Đỏ. Phút 49, hậu vệ Đá Đỏ phá bóng không tốt, tạo cơ hội cho Tavares sút vào góc gần. "
      + "Đến phút 80, chủ nhà còn mất nhạc trưởng Quang Huy vì chấn thương. Văn Bình sau đó được giao đá phạt và bóng đi vào lưới. Đội lên hạng 10 với 13 điểm.",
  },
  {
    id: "b2",
    text: "BBC, đăng 20:27 ngày 22/12: Ricardo agrees to join Trabzonspor from Tottenham. Tottenham agreed to sell the forward for about £10m on Monday. "
      + "The 29-year-old has not played for six months. Ricardo was the only Brazilian in the squad.",
  },
  {
    id: "b3",
    text: "Dân trí, đăng 08:42 ngày 23/12: Huấn luyện viên Marco Silvano cho biết đội sẽ hoạt động tích cực khi chợ mở cửa. "
      + "Tiền đạo Walter Kane chia sẻ: \"Tôi thực sự rất hài lòng ở đội bóng hiện tại.\"",
  },
];
const PREAMBLE = "Bản tin bóng đá sáng ngày 23/12/2026. VnExpress, BBC, Dân trí";

interface Claim {
  text: string;
  quotes?: [string, string][];
  kind?: SentenceKind;
  supported?: boolean;
  nonsense?: boolean;
  fix?: string;
}

function judge({ text, quotes = [], kind = SentenceKind.FACT, supported = true, nonsense = false, fix = "" }: Claim) {
  const evidence = quotes.map(([source, quote]) => ({ source, quote }));
  const verdict: SentenceVerdict = { n: 1, kind, supported, nonsense, evidence, fix, note: "ghi chú" };

  return judgeSentence({ text, verdict, sources: SOURCES, preamble: PREAMBLE });
}

const state = (claim: Claim) => judge(claim).state;
const PLAN: [string, string] = ["b3", "Huấn luyện viên Marco Silvano cho biết đội sẽ hoạt động tích cực"];
const HAPPY: [string, string] = ["b3", "Tôi thực sự rất hài lòng ở đội bóng hiện tại."];
const INJURY: [string, string] = ["b1", "Đến phút 80, chủ nhà còn mất nhạc trưởng Quang Huy vì chấn thương."];
const FREE_KICK: [string, string] = ["b1", "Văn Bình sau đó được giao đá phạt và bóng đi vào lưới."];
const GOAL: [string, string] = ["b1", "Phút 49, hậu vệ Đá Đỏ phá bóng không tốt, tạo cơ hội cho Tavares sút vào góc gần."];
const SALE: [string, string] = ["b2", "Tottenham agreed to sell the forward for about £10m on Monday."];
const IDLE: [string, string] = ["b2", "The 29-year-old has not played for six months."];
const JOIN: [string, string] = ["b2", "Ricardo agrees to join Trabzonspor from Tottenham."];

describe("AC-4 bảng ca lọt lưới của bản chạy thật", () => {
  const praise = "Huấn luyện viên Marco Silvano cũng hài lòng với màn trình diễn.";

  it("cảm xúc gán cho người không nói: trích thật về người đó vẫn không đạt", () => {
    expect(state({ text: praise, quotes: [PLAN] })).toBe(SentenceState.DOUBT);
  });

  it("cảm xúc của người khác không chứng minh cho người này", () => {
    expect(state({ text: praise, quotes: [PLAN, HAPPY] })).toBe(SentenceState.DOUBT);
  });

  it("khai lời dẫn để né thì không được miễn", () => {
    expect(state({ text: praise, kind: SentenceKind.LEAD })).toBe(SentenceState.DOUBT);
  });

  it("câu vô nghĩa bị áp câu sửa dù khai là có nguồn", () => {
    const judged = judge({ text: "Đội phó mặc lời hứa vào niềm tin thì chưa đủ.", kind: SentenceKind.LEAD, nonsense: true, fix: "Lời nói thôi chưa đủ." });

    expect(judged).toMatchObject({ state: SentenceState.PATCH, fix: "Lời nói thôi chưa đủ." });
  });

  it("'bàn duy nhất' phải có trong câu trích", () => {
    expect(state({ text: "Tavares ghi bàn duy nhất ở phút 49.", quotes: [GOAL] })).toBe(SentenceState.DOUBT);
  });

  it("'duy nhất' có bản tiếng Anh tương ứng thì đạt", () => {
    const quote: [string, string] = ["b2", "Ricardo was the only Brazilian in the squad."];

    expect(state({ text: "Ricardo là người Brazil duy nhất trong đội.", quotes: [quote] })).toBe(SentenceState.PROVEN);
  });

  it("mốc phút ghép sai người: câu trích chứa phút đó không nhắc người này", () => {
    expect(state({ text: "Phút 80, Văn Bình đá phạt, bóng đi vào lưới.", quotes: [INJURY, FREE_KICK] })).toBe(SentenceState.DOUBT);
  });

  it("không câu trích nào có mốc phút thì không đạt", () => {
    expect(state({ text: "Phút 80, Văn Bình đá phạt.", quotes: [FREE_KICK] })).toBe(SentenceState.DOUBT);
  });

  it.each([
    ["Tin chuyển nhượng: Ricardo sắp rời Tottenham", "Tin chưa xác nhận: Ricardo sắp rời Tottenham"],
    ["Tin đồn: Ricardo sắp đi", "Tin chưa xác nhận: Ricardo sắp đi"],
    ["Ricardo sắp đi", "Tin chưa xác nhận: Ricardo sắp đi"],
  ])("không chồng hai tiền tố: %s", (headline, expected) => {
    expect(hedgePrefix(headline)).toBe(expected);
  });
});

describe("AC-4 không bắt nhầm câu đúng", () => {
  it.each<[string, [string, string][]]>([
    ["Hàng thủ Đá Đỏ phá bóng lỗi ở phút 49, và Tavares không bỏ lỡ.", [GOAL]],
    ["Phút 80, chủ nhà mất Quang Huy vì đau, rồi Văn Bình đá phạt thành bàn.", [INJURY, FREE_KICK]],
    ["Tottenham đã đồng ý bán tiền đạo này với giá khoảng 10 triệu bảng.", [SALE]],
    ["Anh đã sáu tháng không ra sân dù mới 29 tuổi.", [IDLE]],
    ["Theo BBC, Ricardo đã đồng ý sang Trabzonspor.", [JOIN]],
    ["Ricardo, chân sút 29 tuổi, chuẩn bị rời Tottenham.", [IDLE, JOIN]],
    ["Đội bóng leo lên hạng 10 nhờ có 13 điểm.", [["b1", "Đội lên hạng 10 với 13 điểm."]]],
    ["Walter Kane nói anh rất vui ở đội hiện tại.", [HAPPY, ["b3", "Tiền đạo Walter Kane chia sẻ"]]],
  ])("%s", (text, quotes) => {
    expect(judge({ text, quotes })).toMatchObject({ state: SentenceState.PROVEN });
  });

  it.each([
    "Chào cả nhà, sáng nay có chuyện vui cho người phố núi.",
    "Nghe cũng tiếc thật!",
    "Còn ở sân cỏ trong nước thì sao?",
    "Tin cuối đến từ Argentina.",
    "Rời nước Anh, mình ghé qua Tây Ban Nha một chút.",
    "Chúc mọi người một ngày thật vui!",
  ])("lời dẫn: %s", (text) => {
    expect(judge({ text, kind: SentenceKind.LEAD })).toMatchObject({ state: SentenceState.PROVEN });
  });
});

describe("AC-4 ca bắt nhầm gặp khi soát lại bản chạy thật", () => {
  const source = {
    id: "b4",
    text: "BBC, đăng 09:00 ngày 23/12: Lễ bốc thăm diễn ra vào ngày 11.5.2027. Thirty of the 34 sides in that spot were relegated. "
      + "She won three League Cups in the Women's Super League. It was a first cup win for Vancouver. The club is based in Canada. "
      + "A court in San Isidro convicted six people. Chân sút này đang chơi ở giải Ả Rập Xê Út. Old Trafford khó trả mức lương cao như vậy. "
      + "Mức lương được cho là quá cao so với khả năng chi trả.",
  };
  const whole = source.text.slice(source.text.indexOf("Lễ"));

  it.each([
    "Ngày cần nhớ là 11 tháng 5 năm 2027.",
    "Có 30 trong 34 đội đã xuống hạng.",
    "Cô từng giành ba League Cup.",
    "Đây là lần đầu câu lạc bộ Canada này vô địch.",
    "Tòa án tại San Isidro đã kết tội sáu người.",
    "Anh đang chơi ở giải Saudi Arabia.",
    "Cô giành ba League Cup ở giải nữ Anh.",
  ])("%s", (text) => {
    const verdict: SentenceVerdict = {
      n: 1, kind: SentenceKind.FACT, supported: true, nonsense: false, evidence: [{ source: "b4", quote: whole }], fix: "", note: "",
    };

    expect(judgeSentence({ text, verdict, sources: [source], preamble: PREAMBLE })).toMatchObject({ state: SentenceState.PROVEN, note: "" });
  });

  it("câu trích không nhắc tên, nhưng bài được dẫn có tên", () => {
    const evidence = [{ source: "b4", quote: "Mức lương được cho là quá cao so với khả năng chi trả." }];
    const verdict: SentenceVerdict = { n: 1, kind: SentenceKind.FACT, supported: true, nonsense: false, evidence, fix: "", note: "" };
    const judged = judgeSentence({ text: "Mức lương đó quá sức với đội chủ sân Old Trafford.", verdict, sources: [source], preamble: PREAMBLE });

    expect(judged.state).toBe(SentenceState.PROVEN);
  });

  it.each(["Mà Kane đâu phải người lạ.", "Ghé Canada một chút nhé.", "Chính Kane cũng chẳng ngờ."])("chữ đầu câu đứng trước tên riêng không phải tên: %s", (text) => {
    const named = { id: "b5", text: "BBC, đăng 09:00 ngày 23/12: Hỏi ra thì Kane sang Canada." };
    const evidence = [{ source: "b5", quote: "Hỏi ra thì Kane sang Canada." }];
    const verdict: SentenceVerdict = { n: 1, kind: SentenceKind.FACT, supported: true, nonsense: false, evidence, fix: "", note: "" };

    expect(judgeSentence({ text, verdict, sources: [named], preamble: PREAMBLE })).toMatchObject({ note: "" });
  });

  it("mốc phút nằm ở câu nguồn liền trước người ghi bàn: hỏi một lần, dẫn lại thì nhận", () => {
    const match = { id: "b6", text: "BBC, đăng 09:00 ngày 23/12: Phải đến phút 63, chủ nhà mới hạ được Turner. Từ đường căng ngang, Laborda đệm bóng." };
    const evidence = [{ source: "b6", quote: "Phải đến phút 63, chủ nhà mới hạ được Turner. Từ đường căng ngang, Laborda đệm bóng." }];
    const verdict: SentenceVerdict = { n: 1, kind: SentenceKind.FACT, supported: true, nonsense: false, evidence, fix: "", note: "" };
    const asked = { text: "Người ghi bàn là Laborda ở phút 63.", verdict, sources: [match], preamble: PREAMBLE };

    expect(judgeSentence(asked).state).toBe(SentenceState.DOUBT);
    expect(judgeSentence({ ...asked, reasked: true }).state).toBe(SentenceState.PROVEN);
  });

  it("chữ thường gặp viết hoa đầu tít báo không thành tên riêng", () => {
    const source = { id: "b7", text: "BBC, đăng 09:00 ngày 23/12: Cập nhật Giá bán vào khoảng 10 triệu. Đôi bên chưa chốt giá bán." };
    const evidence = [{ source: "b7", quote: "Đôi bên chưa chốt giá bán." }];
    const verdict: SentenceVerdict = { n: 1, kind: SentenceKind.FACT, supported: true, nonsense: false, evidence, fix: "", note: "" };

    expect(judgeSentence({ text: "Giá bán vẫn chưa chốt.", verdict, sources: [source], preamble: PREAMBLE })).toMatchObject({ note: "" });
  });

  it("chữ viết tắt có dấu chấm không cắt câu làm đôi", () => {
    const spans = sentenceSpans("Còn trận gặp Công an TP. HCM ngày 26/12. Đáy bảng có thể đổi chủ.");

    expect(spans.map((span) => span.text)).toEqual(["Còn trận gặp Công an TP. HCM ngày 26/12.", "Đáy bảng có thể đổi chủ."]);
  });

  it("số có dấu chấm hàng nghìn không cắt câu và không làm rơi chữ số", () => {
    const text = "Anh nộp phạt 40.500 bảng. Khoản này là 40.000 euro thay vì 1.250.000 euro! Xong.";
    const spans = sentenceSpans(text);

    expect(spans.map((span) => span.text)).toEqual(["Anh nộp phạt 40.500 bảng.", "Khoản này là 40.000 euro thay vì 1.250.000 euro!", "Xong."]);
    expect(spans.map((span) => span.text).join(" ")).toBe(text);
  });

  it("bài tiếng Anh viết Ballon d'Or thì câu được gọi là Quả bóng vàng", () => {
    const source = { id: "b7", text: "BBC, đăng 21:00 ngày 23/12: The early contenders for the Ballon d’Or have been named this week." };
    const evidence = [{ source: "b7", quote: "The early contenders for the Ballon d’Or have been named this week." }];
    const verdict: SentenceVerdict = { n: 1, kind: SentenceKind.FACT, supported: true, nonsense: false, evidence, fix: "", note: "" };

    expect(judgeSentence({ text: "Đã có các ứng viên sớm cho Quả bóng vàng.", verdict, sources: [source], preamble: PREAMBLE })).toMatchObject({ note: "" });
  });

  it("một bài gắn mốc phút cho người khác thì gỡ mốc phút, không bỏ câu", () => {
    const left = { id: "b8", text: "VnExpress, đăng 21:00 ngày 22/12: Đến phút 80, chủ nhà mất Quang Huy. Sau đó Văn Bình đá phạt thành bàn." };
    const scored = { id: "b9", text: "Thanh Niên, đăng 21:00 ngày 22/12: Bàn thắng do Văn Bình ghi ở phút 80." };
    const evidence = [{ source: "b9", quote: "Bàn thắng do Văn Bình ghi ở phút 80." }];
    const verdict: SentenceVerdict = { n: 1, kind: SentenceKind.FACT, supported: true, nonsense: false, evidence, fix: "", note: "" };
    const judged = judgeSentence({ text: "Phút 80, Văn Bình đá phạt tung lưới.", verdict, sources: [left, scored], preamble: PREAMBLE });

    expect(judged).toMatchObject({ state: SentenceState.PATCH, fix: "Văn Bình đá phạt tung lưới." });
  });

  it("chữ đầu câu khác dấu với một tên riêng thì không phải tên đó", () => {
    const other = { id: "b13", text: "BBC, đăng 09:00 ngày 23/12: Đội Gia Lai đã hỏi." };
    const source = { id: "b10", text: "BBC, đăng 09:00 ngày 23/12: The two clubs have not agreed a fee yet." };
    const evidence = [{ source: "b10", quote: "The two clubs have not agreed a fee yet." }];
    const verdict: SentenceVerdict = { n: 1, kind: SentenceKind.FACT, supported: true, nonsense: false, evidence, fix: "", note: "" };
    const sources = [source, other];

    expect(judgeSentence({ text: "Giá bán vẫn chưa chốt.", verdict, sources, preamble: PREAMBLE })).toMatchObject({ note: "" });
  });

  it("chữ thường không dấu giống tên thì không tính là nhắc tên khi so mốc phút", () => {
    const left = { id: "b11", text: "VnExpress, đăng 21:00 ngày 22/12: Đến phút 80, chủ nhà mất nhạc trưởng Quang Huy." };
    const scored = { id: "b12", text: "Thanh Niên, đăng 21:00 ngày 22/12: Bàn thắng do Trương Bình ghi ở phút 80." };
    const evidence = [{ source: "b12", quote: "Bàn thắng do Trương Bình ghi ở phút 80." }];
    const verdict: SentenceVerdict = { n: 1, kind: SentenceKind.FACT, supported: true, nonsense: false, evidence, fix: "", note: "" };
    const judged = judgeSentence({ text: "Phút 80, Trương Bình đá phạt.", verdict, sources: [left, scored], preamble: PREAMBLE });

    expect(judged).toMatchObject({ state: SentenceState.PATCH, fix: "Trương Bình đá phạt." });
  });

  it("câu hỏi chuyển đoạn không phải khẳng định", () => {
    expect(state({ text: "Còn đêm qua ở Italy thì sao?", kind: SentenceKind.LEAD })).toBe(SentenceState.PROVEN);
  });
});

describe("AC-4 câu đùa: không đòi nguồn cho lời đùa, vẫn đòi cho dữ kiện", () => {
  const joke = (text: string) => state({ text, kind: SentenceKind.JOKE });

  it.each([
    "Hàng thủ Tottenham mà đóng cửa kiểu này thì trộm cũng ngại vào.",
    "Cả nhà pha ấm trà đi, chuyện này xem không nhanh được đâu.",
    "Xách vali nhanh như đi chợ cuối phiên.",
  ])("lời đùa thuần: %s", (text) => {
    expect(joke(text)).toBe(SentenceState.PROVEN);
  });

  it.each([
    "Huấn luyện viên Marco Silvano cũng hài lòng với màn trình diễn.",
    "Huấn luyện viên cũng hài lòng ra mặt cơ đấy.",
    "Walter Kane chắc đang nghĩ bụng thôi ở lại cho lành.",
    "Marco Silvano tuyên bố từ nay khỏi ngủ.",
    "Thủ kiểu này thì thủng 12 bàn là còn may.",
    "Tối qua hàng thủ đi vắng cả lượt.",
    "Ricardo gia nhập Trabzonspor nhanh hơn người ta trả lời tin nhắn.",
  ])("khai là đùa mà cài dữ kiện hay gán cảm xúc: %s", (text) => {
    expect(joke(text)).toBe(SentenceState.DOUBT);
  });

  it("đùa bằng một tên không có trong bài nào của khối", () => {
    expect(joke("Đá thế này thì Barcelona cũng phải gọi bằng cụ.")).toBe(SentenceState.DOUBT);
  });

  it("dữ kiện trong câu đùa có nguồn thì đạt", () => {
    const text = "Ricardo gia nhập Trabzonspor nhanh hơn người ta trả lời tin nhắn.";

    const joined: [string, string] = ["b2", "Ricardo signed for Trabzonspor and joined the squad."];
    const sources = [...SOURCES.filter(({ id }) => id !== "b2"), { id: "b2", text: `BBC, đăng 20:27 ngày 22/12: ${joined[1]}` }];
    const verdict: SentenceVerdict = {
      n: 1, kind: SentenceKind.JOKE, supported: true, nonsense: false, evidence: [{ source: "b2", quote: joined[1] }], fix: "", note: "",
    };

    expect(judgeSentence({ text, verdict, sources, preamble: PREAMBLE }).state).toBe(SentenceState.PROVEN);
  });

  it("tin toà án, chấn thương, cái chết thì câu đùa bị xoá", () => {
    const verdict: SentenceVerdict = { n: 1, kind: SentenceKind.JOKE, supported: true, nonsense: false, evidence: [], fix: "", note: "" };
    const judged = judgeSentence({ text: "Vui như Tết luôn.", verdict, sources: SOURCES, preamble: PREAMBLE, solemn: true });

    expect(judged).toMatchObject({ state: SentenceState.PATCH, fix: "" });
  });
});

describe("AC-4 code kiểm dẫn chứng", () => {
  const sale = "Tottenham đã đồng ý bán tiền đạo này.";

  it("không có trả lời cho câu thì coi là chưa soát", () => {
    expect(judgeSentence({ text: sale, verdict: undefined, sources: SOURCES, preamble: PREAMBLE }).state).toBe(SentenceState.DOUBT);
  });

  it.each<[string, [string, string][]]>([
    ["không trích gì", []],
    ["câu trích bịa", [["b2", "Tottenham has officially sold the forward today."]]],
    ["sai bài", [["b1", SALE[1]]]],
    ["mã bài lạ", [["b9", SALE[1]]]],
    ["trích quá ngắn", [["b2", "Tottenham agreed"]]],
    ["trích thật nhưng không liên quan", [INJURY]],
  ])("%s", (_name, quotes) => {
    expect(state({ text: sale, quotes })).toBe(SentenceState.DOUBT);
  });

  it("số trong câu lệch số trong bài", () => {
    expect(state({ text: "Tottenham đồng ý bán với giá 12 triệu bảng.", quotes: [SALE] })).toBe(SentenceState.DOUBT);
  });

  it("tên riêng không có trong bài được dẫn", () => {
    expect(state({ text: "Tottenham đồng ý bán Ricardo cho Barcelona.", quotes: [SALE] })).toBe(SentenceState.DOUBT);
  });

  it.each([
    "Đội còn hai trận đá bù vào ngày 25 tháng 12.",
    "Ricardo đã gia nhập Trabzonspor.",
    "Tối qua mọi chuyện đã khác.",
  ])("khai lời dẫn mà có dữ kiện: %s", (text) => {
    expect(state({ text, kind: SentenceKind.LEAD })).toBe(SentenceState.DOUBT);
  });

  it("thiếu nguồn thì áp câu sửa của lượt soát, rỗng là xoá", () => {
    expect(judge({ text: sale, supported: false })).toMatchObject({ state: SentenceState.PATCH, fix: "" });
  });
});
