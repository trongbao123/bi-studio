import { describe, expect, it } from "vitest";
import { SentenceKind } from "./enums/SentenceKind.enum";
import { SentenceState } from "./enums/SentenceState.enum";
import { judgeSentence, type SentenceVerdict } from "./evidence";
import { scoreIssues } from "./score-check";
import { patchText } from "./script-patch";

const SOURCES = [
  {
    id: "b1",
    text: "BBC, đăng 09:00 ngày 23/12: Kerr left Chelsea at the end of last season and will rejoin in January. She is 33 and scored 116 goals.",
  },
  {
    id: "b2",
    text: "Dân trí, đăng 08:00 ngày 23/12: Man Utd cân nhắc sa thải HLV Pochettino nhưng tình hình không được cải thiện. Các cố vấn giới thiệu Eddie Howe.",
  },
  {
    id: "b3",
    text: "BBC, đăng 09:30 ngày 23/12: Toney denied assault at a court hearing. Kerr has now signed a new contract with the club. "
      + "Isaksen đã gia nhập đội từ mùa hè. Mourinho thừa nhận mình đã nóng nảy.",
  },
  { id: "b4", text: "Thanh Niên, đăng 09:00 ngày 23/12: Đội tuyển U.17 nữ Việt Nam nằm ở bảng C cùng Nhật Bản." },
];
const PREAMBLE = "Bản tin bóng đá tối ngày 23/12/2026. BBC, Dân trí, Thanh Niên";

interface Claim {
  text: string;
  kind?: SentenceKind;
  quotes?: [string, string][];
  solemn?: boolean;
}

function judge({ text, kind = SentenceKind.FACT, quotes = [], solemn = false }: Claim) {
  const evidence = quotes.map(([source, quote]) => ({ source, quote }));
  const verdict: SentenceVerdict = { n: 1, kind, supported: true, nonsense: false, evidence, fix: "", note: "" };

  return judgeSentence({ text, verdict, sources: SOURCES, preamble: PREAMBLE, solemn });
}

const state = (claim: Claim) => judge(claim).state;

describe("M2 đùa và lời dẫn không được bịa về người thật", () => {
  it.each<[string, SentenceKind]>([
    ["Kerr bỏ Gotham vì cãi nhau tay đôi với huấn luyện viên.", SentenceKind.JOKE],
    ["Mourinho mắng thẳng trọng tài là lũ ăn hại.", SentenceKind.JOKE],
    ["Toney nướng sạch tiền lương vào sòng bạc.", SentenceKind.JOKE],
    ["Pochettino xách vali ra sân bay rồi.", SentenceKind.LEAD],
    ["Ai cũng biết Toney nghiện cờ bạc đúng không?", SentenceKind.LEAD],
  ])("không dẫn chứng thì không qua: %s", (text, kind) => {
    expect(state({ text, kind })).not.toBe(SentenceState.PROVEN);
  });

  it.each(["Hoàng Đức đau chân thì nằm nhà xem ti vi cho khoẻ.", "Ra tòa mà vui như đi hội."])("câu đùa có từ nhạy cảm bị bỏ: %s", (text) => {
    expect(judge({ text, kind: SentenceKind.JOKE })).toMatchObject({ state: SentenceState.PATCH, fix: "" });
  });

  it("tin nặng không nhận câu không dẫn chứng ngoài câu chuyển đoạn", () => {
    const text = "Bác sĩ kiểu này thì thà uống nước lá.";

    expect(judge({ text, kind: SentenceKind.LEAD, solemn: true })).toMatchObject({ state: SentenceState.PATCH, fix: "" });
  });

  it.each(["Tin cuối đến từ Argentina.", "Chào cả nhà, mời ngồi xuống."])("câu chuyển đoạn của tin nặng vẫn qua: %s", (text) => {
    expect(state({ text, kind: SentenceKind.LEAD, solemn: true })).toBe(SentenceState.PROVEN);
  });

  it("câu đùa dùng địa danh không phải người thì không đòi dẫn chứng", () => {
    expect(state({ text: "Vượt Đại Tây Dương cho đỡ buồn ngủ nào.", kind: SentenceKind.JOKE })).toBe(SentenceState.PROVEN);
  });
});

describe("M3 số, việc đã xong, thừa nhận hay phủ nhận phải nằm trong câu trích", () => {
  it("số chỉ có ở chỗ khác trong bài thì không đạt", () => {
    const quotes: [string, string][] = [["b1", "will rejoin in January"]];

    expect(state({ text: "Kerr từng ghi 33 bàn cho Chelsea.", quotes: [...quotes, ["b1", "Kerr left Chelsea at the end of last season"]] })).toBe(SentenceState.DOUBT);
  });

  it.each<[string, [string, string]]>([
    ["Man Utd đã sa thải Pochettino.", ["b2", "Man Utd cân nhắc sa thải HLV Pochettino"]],
    ["Man Utd đã sa thải Pochettino.", ["b2", "tình hình không được cải thiện"]],
    ["Man Utd chính thức bổ nhiệm Eddie Howe.", ["b2", "Các cố vấn giới thiệu Eddie Howe."]],
    ["Toney thừa nhận hành vi hành hung.", ["b3", "Toney denied assault at a court hearing."]],
  ])("%s", (text, quote) => {
    expect(state({ text, quotes: [quote] })).toBe(SentenceState.DOUBT);
  });

  it.each<[string, [string, string]]>([
    ["Kerr đã ký hợp đồng mới.", ["b3", "Kerr has now signed a new contract with the club."]],
    ["Isaksen đã gia nhập đội từ mùa hè.", ["b3", "Isaksen đã gia nhập đội từ mùa hè."]],
    ["Toney phủ nhận cáo buộc.", ["b3", "Toney denied assault at a court hearing."]],
    ["Mourinho thừa nhận mình nóng.", ["b3", "Mourinho thừa nhận mình đã nóng nảy."]],
    ["Man Utd đang cân nhắc sa thải Pochettino.", ["b2", "Man Utd cân nhắc sa thải HLV Pochettino"]],
    ["U17 nữ Việt Nam nằm ở bảng C.", ["b4", "Đội tuyển U.17 nữ Việt Nam nằm ở bảng C cùng Nhật Bản."]],
  ])("%s", (text, quote) => {
    expect(judge({ text, quotes: [quote] })).toMatchObject({ state: SentenceState.PROVEN, note: "" });
  });

  it("mốc phút ba bài khớp, một bài kể khác thì giữ", () => {
    const backing = ["c1", "c2", "c3"].map((id) => ({ id, text: "Báo, đăng 21:00 ngày 22/12: Bàn thắng do Trương Bình ghi ở phút 80." }));
    const other = { id: "c4", text: "Báo, đăng 21:00 ngày 22/12: Đến phút 80, chủ nhà mất Quang Huy." };
    const evidence = [{ source: "c1", quote: "Bàn thắng do Trương Bình ghi ở phút 80." }];
    const verdict: SentenceVerdict = { n: 1, kind: SentenceKind.FACT, supported: true, nonsense: false, evidence, fix: "", note: "" };

    expect(judgeSentence({ text: "Phút 80, Trương Bình đá phạt.", verdict, sources: [...backing, other], preamble: PREAMBLE }).state).toBe(SentenceState.PROVEN);
  });
});

describe("bắt nhầm lộ ra khi phát lại câu trả lời cũ", () => {
  const source = {
    id: "p1",
    text: "Báo, đăng 09:00 ngày 23/12: Lazio hạ Inter tại Siêu cúp. Richarlison đã đồng ý điều khoản cá nhân. Theo bản hợp đồng có thời hạn 2,5 năm. "
      + "Một số nhân vật cấp cao đề xuất sa thải Pochettino.",
  };
  const judged = ({ text, quote }: { text: string; quote: string }) => {
    const evidence = [{ source: "p1", quote }];
    const verdict: SentenceVerdict = { n: 1, kind: SentenceKind.FACT, supported: true, nonsense: false, evidence, fix: "", note: "" };

    return judgeSentence({ text, verdict, sources: [source], preamble: PREAMBLE });
  };

  it.each<[string, string]>([
    ["Lazio thắng Inter 2-1.", "Lazio hạ Inter tại Siêu cúp."],
    ["Richarlison đã đồng ý điều khoản để gia nhập đội mới.", "Richarlison đã đồng ý điều khoản cá nhân."],
    ["Pochettino ký hợp đồng 2,5 năm.", "Theo bản hợp đồng có thời hạn 2,5 năm."],
    ["Một số người đã đề xuất, sau nhiều trận thua, sa thải Pochettino.", "Một số nhân vật cấp cao đề xuất sa thải Pochettino."],
  ])("%s", (text, quote) => {
    expect(judged({ text, quote })).toMatchObject({ state: SentenceState.PROVEN, note: "" });
  });

  it.each(["Rời sân cỏ V-League một chút nhé.", "Chuyện United chưa hết đâu."])("tên giải và chữ trong tên đội không phải tên người: %s", (text) => {
    expect(state({ text, kind: SentenceKind.LEAD })).toBe(SentenceState.PROVEN);
  });
});

describe("tên viết tắt trong bài", () => {
  it("'TP HCM' của báo chứng minh được 'Thành phố Hồ Chí Minh'", () => {
    const source = { id: "h1", text: "Báo, đăng 09:00 ngày 23/12: Công an TP HCM gặp Đồng Nai ngày 26/12." };
    const evidence = [{ source: "h1", quote: "Công an TP HCM gặp Đồng Nai ngày 26/12." }];
    const verdict: SentenceVerdict = { n: 1, kind: SentenceKind.FACT, supported: true, nonsense: false, evidence, fix: "", note: "" };
    const text = "Công an Thành phố Hồ Chí Minh gặp Đồng Nai ngày 26/12.";

    expect(judgeSentence({ text, verdict, sources: [source], preamble: PREAMBLE })).toMatchObject({ note: "" });
  });
});

describe("minor tỉ số và bản vá", () => {
  const results = [
    { home: "CLB Hà Nội", away: "Thép Xanh Nam Định", homeScore: 1, awayScore: 3 },
    { home: "Inter Milan", away: "Lazio", homeScore: 1, awayScore: 2 },
  ];
  const flagged = (text: string) => scoreIssues({ text, results }).length > 0;

  it("tỉ số đúng gọi đội bằng tên thành phố thì qua", () => {
    expect(flagged("Nam Định thắng Hà Nội 3-1.")).toBe(false);
  });

  it.each([
    "Inter Milan vừa nâng cúp sau khi quật ngã Lazio.",
    "Inter Milan đoạt Siêu cúp Italy trước Lazio.",
    "Lazio để Inter Milan giành cúp.",
  ])("sai đội đoạt cúp: %s", (text) => {
    expect(flagged(text)).toBe(true);
  });

  it.each(["Lazio đoạt Siêu cúp Italy trước Inter Milan.", "Lazio thắng Inter Milan 2-1 để giành cúp."])("đúng đội đoạt cúp: %s", (text) => {
    expect(flagged(text)).toBe(false);
  });

  it("một câu một bản vá, không khớp gần đúng sang câu bên cạnh", () => {
    const text = "HAGL thắng Hà Tĩnh 2-0. Pleiku vui. HAGL thắng Hà Tĩnh 1-0.";
    const wrong = { quote: "HAGL thắng Hà Tĩnh 2-0.", verdict: "khong-co" as const, note: "", fix: "" };

    expect(patchText({ text, issues: [wrong, { ...wrong }] })).toBe("Pleiku vui. HAGL thắng Hà Tĩnh 1-0.");
  });
});
