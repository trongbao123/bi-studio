import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import {
  assembleLifeTeaser, bodyEventIssues, bridgeIssues, hookIssues, lifeNarratorFirstPerson, lifeTeaserIssues, LIFE_BRIDGE_MAX_CHARS,
  LIFE_BRIDGE_MIN_CHARS, lifeConflictTerms, LIFE_LEAD_MAX_CHARS, LIFE_LEAD_MAX_SECONDS, LIFE_READING_CHARS_PER_SECOND, LIFE_SECOND_EVENT_CHARS, lifeTurnTerms, stripLifeMarkers, LIFE_TRAILER_MAX_CHARS, LIFE_TRAILER_MIN_CHARS, splitLifeTeaser,
} from "./life-teaser";


/** Lexicon riêng cho test: mục ngắn hoặc từ chung, không phải lexicon thật; từ đơn đa nghĩa cố ý vắng mặt (L-0007). */
const TEST_LEXICON = {
  "life.teaser_conflict_terms": { list: ["quát", "tát", "đuổi", "ném", "giấu giếm", "phụ bạc"] },
  "life.teaser_turn_terms": { list: ["bỗng", "reo"] },
  "life.bridge_time_terms": { list: ["hôm ấy", "cái đêm", "mười năm trước", "sau mười năm"] },
  "life.bridge_cause_terms": { list: ["để hiểu", "kể lại", "bắt đầu từ"] },
  "life.bridge_stop_words": { list: ["tôi", "những", "nhưng"] },
};

beforeEach(() => installPromptPack({ ...buildFixturePack(), ...TEST_LEXICON }));
afterEach(() => installPromptPack(buildFixturePack()));

const TEASER =
  "“Cút ra khỏi nhà tôi ngay!” Mẹ chồng tôi quát lên, ném chiếc va li của tôi xuống sân. Cả xóm đứng nhìn, còn chồng tôi thì cúi mặt, không nói nổi một lời bênh vợ. Tôi đứng giữa trời nắng gắt, tay run bần bật, nhìn cánh cổng sắt khép lại sau lưng.";
const BRIDGE = "Nhưng để hiểu vì sao tôi phải đứng ngoài cổng hôm ấy, phải kể lại từ cái đêm tôi về làm dâu nhà này.";
const OPEN_EVENT = "Bỗng có tiếng gõ cửa dồn dập vang lên giữa đêm khuya.";

const filler = (count: number, tag: string) => Array.from({ length: count }, (_, i) => `Đoạn ${tag} số ${i} kể thêm một chi tiết về căn nhà cũ và buổi chiều ${i}.`);
const bodyWith = (teaser: string) => [OPEN_EVENT, ...filler(30, "đầu"), teaser, ...filler(30, "cuối")].join("\n\n");

/** Mở đầu kiểu video #8: ~1300 ký tự tả kho rơm, xe đạp, bữa cơm — không có biến cố nào. */
const OPENING_8 = Array.from(
  { length: 14 },
  (_, i) => `Chiều ${i % 3 === 0 ? "ấy" : "đó"} nhà tôi có kho rơm ở góc vườn, chiếc xe cũ dựng cạnh hiên, và mâm cơm ${i} món nghi ngút khói trên chiếc chiếu hoa.`,
).join(" ");

describe("splitLifeTeaser / assembleLifeTeaser — round-trip", () => {
  it("ghép rồi tách trả lại đúng teaser, câu nối, thân", () => {
    const body = bodyWith(TEASER);
    const parts = splitLifeTeaser(assembleLifeTeaser(TEASER, BRIDGE, body));
    expect(parts).toEqual({ teaser: TEASER, bridge: BRIDGE, body });
  });

  it("content không teaser → body = content", () => {
    const content = bodyWith(TEASER);
    expect(splitLifeTeaser(content)).toEqual({ teaser: null, bridge: null, body: content });
  });

  it("content rỗng hoặc chỉ một đoạn → không teaser", () => {
    expect(splitLifeTeaser("").teaser).toBeNull();
    expect(splitLifeTeaser(TEASER).body).toBe(TEASER);
  });

  it("đoạn 1 vừa độ dài nhưng không có trong thân (truyện cũ mở bằng 2 đoạn ngắn) → không nhận là teaser", () => {
    const content = `${TEASER}\n\n${BRIDGE}\n\n${filler(40, "x").join("\n\n")}`;
    expect(splitLifeTeaser(content).teaser).toBeNull();
  });
});

it("nhận diện teaser cũ không marker qua câu nối và đoạn trích trong thân", () => {
  const body = bodyWith(TEASER);
  expect(splitLifeTeaser([TEASER, BRIDGE, body].join("\n\n"))).toEqual({ teaser: TEASER, bridge: BRIDGE, body });
});

describe("C1 hookIssues — 300 ký tự đầu video có xung đột", () => {
  it("teaser có thoại → đạt", () => {
    expect(hookIssues(TEASER)).toEqual([]);
  });

  it("không thoại nhưng có động từ xung đột → đạt", () => {
    expect(hookIssues("Bà ta tát tôi một cái rồi đuổi tôi ra khỏi cổng, tay còn run lên vì giận.")).toEqual([]);
  });

  it("chỉ tả cảnh → trượt, nêu số ký tự", () => {
    const issues = hookIssues(OPENING_8.slice(0, 300));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain("300");
  });

  it("xung đột nằm ngoài 300 ký tự đầu thì không tính", () => {
    expect(hookIssues(`${OPENING_8.slice(0, 320)} Bà ta quát lên.`)).toHaveLength(1);
  });
});

describe("C2 bodyEventIssues — biến cố trong 1300 ký tự đầu thân", () => {
  it("mở đầu kiểu video #8 (tả kho rơm/xe đạp/bữa cơm) → trượt", () => {
    expect(OPENING_8.length).toBeGreaterThan(LIFE_SECOND_EVENT_CHARS);
    const issues = bodyEventIssues(OPENING_8);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain(String(LIFE_SECOND_EVENT_CHARS));
  });

  it("có từ biến cố trong 1300 ký tự đầu → đạt", () => {
    expect(bodyEventIssues(`${OPENING_8.slice(0, 600)} Bỗng tiếng chuông reo.`)).toEqual([]);
  });

  it("không có từ khoá nhưng có đối thoại qua lại (≥ 4 lượt thoại trong 1300 ký tự đầu) → đạt: cảnh đang diễn ra", () => {
    const exchange = ["— Con ăn sau nghen, chỗ đó má để cho bạn thằng Nam.", "— Dạ.", "— Anh Tài là người làm thuê, ở nhà ảnh cứ tới giờ là xới cơm.", "— Anh vô tắm đi, lát em ăn với anh."].join("\n");
    expect(bodyEventIssues(exchange)).toEqual([]);
  });

  it("chỉ 1–3 lượt thoại và tả cảnh → vẫn trượt (mở đầu #8 có 1 lượt thoại)", () => {
    expect(bodyEventIssues(`— Mày đạp đi được thì đạp về được.\n${OPENING_8}`)).toHaveLength(1);
  });

  it("biến cố nằm sau ký tự thứ 1300 → trượt", () => {
    expect(bodyEventIssues(`${OPENING_8.slice(0, 1400)} Bỗng tiếng chuông reo.`)).toHaveLength(1);
  });
});

describe("C3 bridgeIssues — câu nối về đầu truyện", () => {
  it("có mốc thời gian/nhân quả, ngôi 1 có 'tôi' → đạt", () => {
    expect(bridgeIssues(BRIDGE, true)).toEqual([]);
  });

  it("'Mọi chuyện là thế.' → trượt (quá ngắn, thiếu mốc)", () => {
    expect(bridgeIssues("Mọi chuyện là thế.", true).length).toBeGreaterThan(0);
  });

  it("đủ dài nhưng thiếu mốc thời gian/nhân quả → trượt", () => {
    const issues = bridgeIssues("Mọi chuyện rồi cũng diễn ra như vậy thôi mà, chẳng ai ngờ tới điều đó.", true);
    expect(issues.some((i) => i.includes("[life.teaser_issue_bridge_anchor]"))).toBe(true);
  });

  it("ngôi thứ ba mà có 'tôi' → trượt; ngôi 1 mà thiếu 'tôi' → trượt", () => {
    expect(bridgeIssues(BRIDGE, false).some((i) => i.includes("[life.teaser_issue_stray_first_person]"))).toBe(true);
    expect(bridgeIssues("Nhưng để hiểu vì sao bà Năm đứng ngoài cổng hôm ấy, phải kể lại từ cái đêm bà về làm dâu nhà này.", true).some((i) => i.includes("[life.teaser_issue_missing_first_person]"))).toBe(true);
  });

  it("ngôi không xác định (null) → không kiểm ngôi", () => {
    expect(bridgeIssues("Nhưng để hiểu vì sao bà Năm đứng ngoài cổng hôm ấy, phải kể lại từ cái đêm bà về làm dâu nhà này.", null)).toEqual([]);
  });

  it("câu nối có thoại → trượt", () => {
    expect(bridgeIssues(`Hôm ấy, bà bảo: “Vào nhà đi con, kể lại từ đêm đầu tiên.” rồi cười buồn với tôi.`, true).length).toBeGreaterThan(0);
  });

  it("biên độ dài 40–240", () => {
    const withLength = (n: number) => `${"Đêm ấy ".repeat(40)}tôi`.slice(0, n - 1).concat("i");
    expect(bridgeIssues(withLength(LIFE_BRIDGE_MIN_CHARS - 1), null).some((i) => i.includes("[life.teaser_issue_bridge_length]"))).toBe(true);
    expect(bridgeIssues(withLength(LIFE_BRIDGE_MAX_CHARS + 1), null).some((i) => i.includes("[life.teaser_issue_bridge_length]"))).toBe(true);
    expect(bridgeIssues(withLength(LIFE_BRIDGE_MIN_CHARS), null).some((i) => i.includes("[life.teaser_issue_bridge_length]"))).toBe(false);
    expect(bridgeIssues(withLength(LIFE_BRIDGE_MAX_CHARS), null).some((i) => i.includes("[life.teaser_issue_bridge_length]"))).toBe(false);
  });
});

describe("C3 nối cụt không lọt (review F2): mốc phải là CỤM và câu nối phải quay về đầu truyện", () => {
  const OPENING = "Bỗng có tiếng gõ cửa dồn dập vang lên giữa đêm khuya, tôi chạy ra mở cánh cửa gỗ.";

  it.each([
    "Tôi hồi hộp nhìn theo bóng mẹ chồng khuất dần sau cánh cổng gỗ cũ kỹ, lòng nặng trĩu.",
    "Tôi đứng lặng giữa ánh sáng vàng vọt của căn bếp, tay vẫn run lên từng hồi một.",
    "Mọi chuyện cứ thế ngày càng tệ hơn, chẳng ai trong nhà còn nói với ai lời nào nữa.",
  ])("từ đơn đa nghĩa (hồi/sáng/ngày) không phải mốc: %s", (bridge) => {
    expect(bridgeIssues(bridge, true, OPENING).length).toBeGreaterThan(0);
  });

  it("câu nối mẫu của chủ kênh đạt", () => {
    const sample = "Nhưng để hiểu vì sao tôi phải đứng đó, phải kể lại từ cái đêm tôi về làng, sau mười năm xa cách.";
    expect(bridgeIssues(sample, true, OPENING)).toEqual([]);
  });

  it("có mốc thời gian dạng cụm nhưng không dẫn ngược và không chung từ nào với đầu thân → trượt", () => {
    const issues = bridgeIssues("Hôm ấy tôi ăn cơm xong rồi đi làm như mọi ngày thôi, chẳng có gì khác cả.", true, OPENING);
    expect(issues.some((issue) => issue.includes("[life.teaser_issue_bridge_return]"))).toBe(true);
  });

  it("mốc cụm + chung từ với đầu thân (cửa) → đạt", () => {
    expect(bridgeIssues("Hôm ấy tôi cũng đứng ngoài cửa như thế này thôi, nhưng là cánh cửa nhà chồng cũ.", true, OPENING)).toEqual([]);
  });

  it("'mười năm trước' là mốc cụm hợp lệ khi dẫn ngược", () => {
    expect(bridgeIssues("Mọi chuyện bắt đầu từ mười năm trước, khi tôi còn là cô dâu mới của nhà này.", true, OPENING)).toEqual([]);
  });
});

describe("C2 lexicon không overfit (review F3): từ đơn đa nghĩa không tính là biến cố", () => {
  const AMBIGUOUS_SCENE = [
    "Mẹ tôi là một bà hàng xóm hiền lành, ít nói, quanh năm ngồi vá áo bên cửa sổ.",
    "Trong ngăn kéo tủ có mấy cuộn chỉ, vài chiếc kim và một cái đê bằng đồng.",
    "Bệnh viện huyện cách nhà chừng ba cây số, đường đất đỏ.",
    "Ông ngoại được chôn sau vườn chuối từ lâu lắm rồi.",
    "Bà cất chìa khóa dưới chậu hoa, giấu kỹ trong lớp đất ẩm.",
    "Nhà có lệ cấm hút thuốc trong bếp, ai cũng nhớ.",
    "Hàng xóm chê nhà tôi nghèo nhưng sạch sẽ, gọn gàng.",
    "Ngăn đá tủ lạnh lúc nào cũng đóng tuyết dày, ít ai mở.",
  ];
  const SCENE_1300 = Array.from({ length: 4 }, () => AMBIGUOUS_SCENE.join(" ")).join(" ").slice(0, LIFE_SECOND_EVENT_CHARS);

  it("1300 ký tự tả cảnh có 'phụ nữ / ngăn kéo / bệnh viện / chôn / giấu / cấm / chê' → vẫn TRƯỢT", () => {
    expect(SCENE_1300.length).toBeGreaterThanOrEqual(1200);
    expect(bodyEventIssues(SCENE_1300)).toHaveLength(1);
  });

  it.each(["phụ", "ngăn", "giấu", "cấm", "chê", "chôn", "bệnh viện", "lấn", "xấu hổ", "khinh"])("từ đơn '%s' không còn trong lexicon", (term) => {
    expect([...lifeConflictTerms(), ...lifeTurnTerms()]).not.toContain(term);
  });

  it("cụm có ngữ cảnh vẫn tính: 'giấu giếm', 'phụ bạc', 'bị chê bai'", () => {
    expect(bodyEventIssues("Chồng tôi giấu giếm chuyện đó suốt ba năm.")).toEqual([]);
    expect(bodyEventIssues("Anh đã phụ bạc tôi.")).toEqual([]);
  });
});

describe("marker bền cho teaser (review F1)", () => {
  const body = ["Bỗng có tiếng gõ cửa dồn dập giữa đêm.", ...Array.from({ length: 10 }, (_, i) => `Đoạn ${i} kể thêm chi tiết về căn nhà cũ.`)].join("\n\n");

  it("teaser và câu nối nhận ra bằng marker kể cả khi teaser KHÔNG còn nằm trong thân", () => {
    const content = assembleLifeTeaser(TEASER, BRIDGE, body);
    const parts = splitLifeTeaser(content);
    expect(parts).toEqual({ teaser: TEASER, bridge: BRIDGE, body });
  });

  it("marker vô hình (không phải chữ), không làm lệch độ dài đoạn", () => {
    const content = assembleLifeTeaser(TEASER, BRIDGE, body);
    expect(content.replace(/[\u2063\u2064]/g, "")).toBe(`${TEASER}\n\n${BRIDGE}\n\n${body}`);
  });

  it("stripLifeMarkers bỏ marker để TTS/phụ đề không thấy", () => {
    expect(stripLifeMarkers(assembleLifeTeaser(TEASER, BRIDGE, body))).toBe(`${TEASER}\n\n${BRIDGE}\n\n${body}`);
  });

});

describe("trailer do người dẫn kể", () => {
  const bridge = "Hôm nay Radio Đời mời quý vị nghe câu chuyện của Lan.";
  const body = "Tôi tên là Lan, năm nay 32 tuổi. Sau 10 năm, mẹ chồng đuổi tôi ra khỏi nhà. Bà nói: “Đi đi con!”";
  const facts = "Bà đuổi Lan ra sân. — Đi đi con! Lan 32 tuổi, làm dâu đã 10 năm.";
  const ending = ". Vì sao bà im lặng?";
  const trailerAt = (length: number, start = facts) => (start + " ").padEnd(length - ending.length, "a") + ending;
  const channelName = "Radio Đời";
  const promise = { title: "Mẹ chồng đuổi con dâu", scene: "Mẹ chồng đuổi con dâu" };
  const issuesOf = (trailer: string, transition = bridge, protagonist?: string) =>
    lifeTeaserIssues({ content: assembleLifeTeaser(trailer, transition, body), protagonist, promise, channelName });

  it("quy đổi thời lượng bằng tốc độ đọc của kênh", () => {
    expect(LIFE_TRAILER_MIN_CHARS).toBe(40 * LIFE_READING_CHARS_PER_SECOND);
    expect(LIFE_TRAILER_MAX_CHARS).toBe(60 * LIFE_READING_CHARS_PER_SECOND);
    expect(LIFE_LEAD_MAX_CHARS).toBe(LIFE_LEAD_MAX_SECONDS * LIFE_READING_CHARS_PER_SECOND);
  });

  it.each([[519, false], [520, true], [780, true], [781, false]])("trailer %i ký tự, đạt = %s", (length, passes) => {
    expect(issuesOf(trailerAt(length as number)).length === 0).toBe(passes);
  });

  it("kể bằng lời người dẫn, được bỏ số, thoại, tên người kể và câu hỏi kết", () => {
    const trailer = trailerAt(600, "Bà đuổi con dâu ra sân. Ở đó có chị Liên, anh Hoàng, cô Mai và chú Đức.").replace(ending, ". Bà quay vào nhà.");
    expect(issuesOf(trailer)).toEqual([]);
  });

  it("chi tiết số được nhắc vẫn cần nguồn", () => {
    expect(issuesOf(trailerAt(600, facts + " Lan có 10.000.000 đồng."))).toContain("[life.trailer_issue_numbers]");
  });

  it("AC-1 xung đột sau 20 giây hoặc sai tiêu đề đều bị trả lại", () => {
    const wrong = facts.replace("đuổi", "tát");
    expect(issuesOf(trailerAt(620, wrong.padEnd(270, "x") + " đuổi")).join(" ")).toContain("20");
  });

  it("AC-1 ưu tiên hành động trên tiêu đề khi cảnh ghi thêm một xung đột khác", () => {
    const content = assembleLifeTeaser(trailerAt(600, facts.replace("đuổi", "tát")), bridge, body);
    const scene = "Mẹ chồng tát con dâu ở Hà Nội sau 10 năm.";
    const check = (title: string) => lifeTeaserIssues({ content, promise: { title, scene }, channelName });
    expect(check("Mẹ chồng đuổi dâu về Hà Nội").join(" ")).toContain("20");
    expect(check("Ngày về Hà Nội").join(" ")).not.toContain("20");
    const unrelated = assembleLifeTeaser(trailerAt(600, "Ở Hà Nội sau 10 năm, chị Lan về quê."), bridge, body);
    expect(lifeTeaserIssues({ content: unrelated, promise: { title: "Ngày về Hà Nội", scene } }).join(" ")).toContain("20");
  });

  it("AC-4 thân trùng sáu từ, kể cả cách viết khác dấu câu, nhưng cho phép năm từ", () => {
    const start = facts + " Sau mười mùa đông, tôi chờ.";
    const trailer = trailerAt(600, start);
    const check = (added: string) => lifeTeaserIssues({ content: assembleLifeTeaser(trailer, bridge, body + added), promise, channelName });
    expect(check(" Sau mười mùa đông tôi ngủ.")).toEqual([]);
    expect(check(" SAU MƯỜI mùa đông tôi chờ.").join(" ")).toContain("6");
  });

  it.each([
    ["MID_SCENE", "— Đi đi con! Bà đuổi Lan khỏi sân.", true],
    ["MID_SCENE", "Bà đuổi Lan khỏi sân. — Đi đi con!", false],
    ["CLOCK", "Chỉ còn 2 giờ trước lúc bà đuổi Lan khỏi sân.", true],
    ["CLOCK", "Bà đuổi Lan khỏi sân trước cả họ.", false],
    ["CLOCK", "Chỉ còn 2 giờ, bà tát Lan.", false],
  ] as const)("AC-2 %s chấm theo câu vào cảnh: %s", (style, teaser, passes) => {
    const source = body + " Chỉ còn 2 giờ nữa xe chạy.";
    const content = assembleLifeTeaser(teaser, "", source);
    expect(splitLifeTeaser(content)).toEqual({ teaser, bridge: "", body: source });
    const issues = lifeTeaserIssues({ content, openingStyle: style as OpeningStyle, promise, channelName });
    expect(issues.length === 0).toBe(passes);
  });

  it("AC-3 số năm bằng chữ được đối chiếu với số ở thân", () => {
    const start = facts.replace("Lan 32 tuổi, làm dâu đã 10 năm.", "Chị làm dâu mười năm.");
    expect(issuesOf(trailerAt(600, start))).toEqual([]);
    expect(issuesOf(trailerAt(600, start.replace("mười năm", "mười lăm năm")))).toContain("[life.trailer_issue_numbers]");
  });

  it.each(["những năm tháng ấy", "một ngày nọ"])("cụm kể chuyện %s không cung cấp số cụ thể dù cũng xuất hiện trong thân", detail => {
    const source = body + " Tôi nhớ " + detail + ".";
    const start = "Bà đuổi Lan ra sân. — Đi đi con! Chị nhớ " + detail + ".";
    const content = assembleLifeTeaser(trailerAt(600, start), bridge, source);
    expect(lifeTeaserIssues({ content, promise, channelName })).toEqual([]);
  });

  it.each([["những năm tháng ấy", "5 tháng"], ["một ngày nọ", "1 ngày"]])("cách kể %s trong thân không chứng minh số %s trên trailer", (generic, amount) => {
    const source = body + " Tôi nhớ " + generic + ".";
    const content = assembleLifeTeaser(trailerAt(600, facts + " Chị chờ " + amount + "."), bridge, source);
    expect(lifeTeaserIssues({ content, promise, channelName })).toContain("[life.trailer_issue_numbers]");
  });

  it("hư từ trùng từ tiêu đề không tạo cụm nhận diện xung đột", () => {
    const title = "Bị đuổi khỏi nhà vì không có con";
    const source = body + " Vì không có tiền. Vì không có chỗ. Vì không có người.";
    const content = assembleLifeTeaser(trailerAt(600), bridge, source);
    expect(lifeTeaserIssues({ content, promise: { title, scene: title }, channelName }).join(" ")).not.toContain("vì không có");
  });

  it("AC-3 chỉ nhận câu thoại có trong thân nguồn", () => {
    const invented = trailerAt(600, facts.replace("Đi đi con!", "Đừng làm thế!"));
    expect(issuesOf(invented).join(" ").toLowerCase()).toContain("trailer_issue_dialogue");
  });

  it("AC-1 CLOCK dùng cụm ghép gan ngoài từ điển hành động", () => {
    const promised = { title: "Vợ Lên Bàn Mổ Ghép Gan", scene: "Vợ sắp ghép gan" };
    const content = assembleLifeTeaser("10:00 sáng máy bay hạ cánh. Vợ tôi vào phòng ghép gan lúc trưa.", "", body + " Chuyến bay lúc 10:00 sáng.");
    expect(lifeTeaserIssues({ content, promise: promised, openingStyle: "CLOCK" as OpeningStyle })).toEqual([]);
  });

  it.each([
    ["“Cút đi. Đừng về.”", false],
    ["“Cút đi.” Bà quay sang tôi. “Đừng về.”", true],
    ["“Đừng về. Cút đi.”", true],
    ["— Cút đi. — Đừng về.", true],
  ] as const)("AC-3 lời trích nhiều câu giữ thứ tự trong cùng lượt thoại: %s", (turn, unsupported) => {
    const trailer = trailerAt(600, facts.replace("— Đi đi con!", "“Cút đi. Đừng về.”"));
    const source = body.replace("“Đi đi con!”", turn);
    const content = assembleLifeTeaser(trailer, bridge, source);
    const issues = lifeTeaserIssues({ content, promise, channelName });
    expect(issues.some(issue => issue.toLowerCase().includes("trailer_issue_dialogue"))).toBe(unsupported);
  });

  it.each([
    ["Không!", "“Không, con không đi đâu.”", true],
    ["Cho con về nhà.", "“Mẹ không cho con về nhà.”", true],
    ["Đi đi con!", "—Đi đi con!", false],
  ] as const)("AC-3 chỉ trích câu nguyên vẹn: %s", (quote, turn, unsupported) => {
    const trailer = trailerAt(600, facts.replace("— Đi đi con!", `“${quote}”`));
    const source = body.replace("“Đi đi con!”", turn);
    const content = assembleLifeTeaser(trailer, bridge, source);
    const issues = lifeTeaserIssues({ content, promise, channelName });
    expect(issues.includes("[life.trailer_issue_dialogue]")).toBe(unsupported);
  });

  it("AC-3 MID_SCENE không tách một từ thành lời thoại mở cảnh", () => {
    const source = body + " “Mẹ không cho con về.”";
    const content = assembleLifeTeaser("“Mẹ!” Bà đuổi Lan.", "", source);
    const issues = lifeTeaserIssues({ content, promise, openingStyle: "MID_SCENE" as OpeningStyle });
    expect(issues).toContain("[life.opening_issue_mid_scene]");
  });

  it("AC-3 lấy được câu thứ hai của một lượt thoại nguồn", () => {
    const source = body.replace("“Đi đi con!”", "\n— Ra ngoài ngay. Đi đi con!");
    const content = assembleLifeTeaser(trailerAt(600), bridge, source);
    expect(lifeTeaserIssues({ content, promise, channelName })).toEqual([]);
  });

  it("AC-1 cửa sổ kết thúc giữa một từ không làm từ đó thành từ khoá", () => {
    const start = "a".repeat(255) + " đuổiXYZ " + facts.replace("đuổi", "tát");
    expect(issuesOf(trailerAt(700, start)).join(" ")).toContain("20");
  });

  it.each([
    ["MID_SCENE", "— Đi đâu vậy! Bà đuổi Lan.", "Lời khác."],
    ["MID_SCENE", "-10 độ, bà đuổi Lan.", "Trời lạnh."],
    ["CLOCK", "Chỉ còn 2 giờ để đuổi Lan.", "Sẽ hết hạn sau 3 giờ."],
    ["CLOCK", "Một tiếng thét vang lên, bà đuổi Lan.", "Tôi nghe một tiếng thét."],
    ["CLOCK", "Bà quát hai tiếng rồi đuổi Lan.", "Mẹ quát hai tiếng."],
  ] as const)("hồi quy nguồn %s: %s", (style, teaser, source) => {
    const content = assembleLifeTeaser(teaser, "", body + " " + source);
    expect(lifeTeaserIssues({ content, promise, openingStyle: style as OpeningStyle }).length).toBeGreaterThan(0);
  });

  it("chỉ đếm mốc thời gian được cả trailer và thân dùng trong 120 giây đầu", () => {
    const trailer = trailerAt(600, facts);
    const repeated = assembleLifeTeaser(trailer, bridge, body + " Đây là lần đầu sau mười năm.");
    expect(lifeTeaserIssues({ content: repeated, promise, channelName }).join(" ")).toContain("10 năm");
    const later = assembleLifeTeaser(trailer, bridge, body + " Tiếng gió ngoài hiên nhỏ dần.".repeat(75) + "Đã 10 năm.");
    expect(lifeTeaserIssues({ content: later, promise, channelName })).toEqual([]);
  });

  const openingIssuesFor = (text: string, start = facts) => lifeTeaserIssues({
    content: assembleLifeTeaser(trailerAt(600, start), bridge, body + " " + text),
    promise, channelName,
  }).join(" ");

  it.each(["Chưa dừng ở đó", "BẤT NGỜ", "đột ngột", "lặng lẽ xuất hiện", "không ai ngờ", "biến cố ập đến", "rộ tin"])("cụm bản tin %s bị bắt ở cả lời dẫn lẫn đầu thân", phrase => {
    expect(openingIssuesFor(phrase)).toContain(phrase.toLowerCase());
    expect(openingIssuesFor("", facts + " " + phrase)).toContain(phrase.toLowerCase());
    expect(openingIssuesFor("Hiên nhà đón gió. ".repeat(100) + phrase)).toBe("");
  });

  it("LIFE-EMOTION: từ cảm xúc 'chết lặng' không còn bị chặn dù lặp trong khuôn 'khiến … chết lặng'", () => {
    expect(openingIssuesFor("Lời ấy khiến mẹ chết lặng.", facts + " Câu hỏi khiến bà con chết lặng.")).toBe("");
  });

  it("bắt cả mốc chỉ lặp trong thân, nhận ra cách đọc bằng chữ", () => {
    expect(openingIssuesFor("Đã mười năm. Rồi 10 năm trôi qua.", facts.replace("10 năm", "bao lâu"))).toContain("10 năm");
  });

  it("cụm định danh xung đột được nói hai lần trong toàn đoạn mở", () => {
    const title = "Bỏ vợ nghèo lấy vợ giàu";
    const trailer = trailerAt(600, "Anh bỏ vợ nghèo. " + facts);
    const check = (rest: string) => lifeTeaserIssues({
      content: assembleLifeTeaser(trailer, bridge, body + " " + rest),
      promise: { title, scene: title }, channelName,
    }).join(" ");
    expect(check("Người đã bỏ vợ nghèo giờ về quê.")).toBe("");
    expect(check("Người đã bỏ vợ nghèo giờ về quê. Ai nói anh bỏ vợ nghèo?")).toContain("bỏ vợ");
    expect(check("Anh bỏ bát đũa. Mẹ bỏ con cá vào nồi.")).toBe("");
  });

  it("sau câu xưng tên đi thẳng vào cảnh, không lược thuật lại ly hôn ngay cả khi mới nhắc hai lần", () => {
    const terms = { list: ["đuổi", "ly hôn"] };
    installPromptPack({ ...buildFixturePack(), ...TEST_LEXICON, "life.teaser_conflict_terms": terms });
    const trailer = trailerAt(600, facts + " Giờ ly hôn, chị quay về xóm cũ.");
    const check = (sentence: string) => lifeTeaserIssues({
      content: assembleLifeTeaser(trailer, bridge, "Tôi là Lan, 32 tuổi. " + sentence + "\n\n" + body),
      promise, channelName,
    }).join(" ");
    expect(check("Mới ly hôn xong, tôi chẳng còn chốn để về.")).toContain("ly hôn");
    expect(check("Mẹ đưa tôi tờ đơn ly hôn nhàu góc.")).toBe("");
    expect(check("Tôi vừa cầm lấy tờ đơn ly hôn mẹ đưa.")).toBe("");
  });

  it("chỉ loại Sau kèm số năm, kể cả số ước lượng", () => {
    for (const start of ["Sau gần 10 năm, ", "Sau hơn mười năm, "]) {
      expect(issuesOf(trailerAt(600, start + facts))).toContain("[life.trailer_issue_retrospective]");
    }
    expect(issuesOf(trailerAt(600, "Sau bữa cơm năm ấy, " + facts))).toEqual([]);
  });

  it("Tết và địa danh không được tính thành người thứ tư", () => {
    const trailer = trailerAt(600, facts + " Về Hà Nội ăn Tết, chị Liên cùng Đức đỡ bà.");
    expect(issuesOf(trailer)).toEqual([]);
  });

  it("AC-3 câu chào gọi đúng kênh", () => {
    expect(issuesOf(trailerAt(600), bridge.replace(channelName, "Radio X")).length).toBeGreaterThan(0);
  });

  it("cho phép không gọi tên nhưng metadata người kể vẫn phải đúng nguồn", () => {
    expect(issuesOf(trailerAt(600, facts.replaceAll("Lan", "con dâu")), bridge, "Lan")).toEqual([]);
    expect(issuesOf(trailerAt(600, facts.replaceAll("Lan", "Linh")), bridge, "Linh")).toContain("[life.trailer_issue_name]");
  });

  it("lời dẫn và thân cùng sửa sai một dữ kiện vẫn bị đối chiếu với bản gốc", () => {
    const trailer = trailerAt(600, facts.replace("32 tuổi", "36 tuổi"));
    const changedBody = body.replace("32 tuổi", "36 tuổi");
    const content = assembleLifeTeaser(trailer, bridge, changedBody);
    expect(lifeTeaserIssues({ content, sourceBody: body, promise, channelName })).toContain("[life.trailer_issue_numbers]");
  });

  it("không xóa bằng chứng của trailer khỏi thân sau lượt đọc lại", () => {
    const changedBody = body.replace("32 tuổi", "người trong làng");
    const content = assembleLifeTeaser(trailerAt(600), bridge, changedBody);
    expect(lifeTeaserIssues({ content, sourceBody: body, promise, channelName })).toContain("[life.trailer_issue_numbers]");
  });

  it("chỉ nhắc tên kênh trong diễn biến chưa thành lời chào", () => {
    expect(issuesOf(trailerAt(600), "Tôi thấy Radio Đời ghi ở ngoài cửa.")).toContain("[life.trailer_issue_transition]");
  });

  it("tên trong lời thoại của khách không thay cho tên người tự kể", () => {
    const visit = "— Con là Tú đây, mẹ mở cửa đi.\n\n" + body;
    const content = assembleLifeTeaser(trailerAt(600), bridge, visit);
    expect(lifeTeaserIssues({ content, protagonist: "Lan" })).toEqual([]);
  });

  it("phải chào kênh, lời chào có thể hơn một câu", () => {
    expect(issuesOf(trailerAt(600), "")).toContain("[life.trailer_issue_transition]");
    expect(issuesOf(trailerAt(600), bridge + " Mời nghe.")).toEqual([]);
  });
});

describe("lifeNarratorFirstPerson — ngôi kể từ dòng 'Người kể' của dàn ý", () => {
  it.each([
    ["Người kể: người vợ, xưng tôi", true],
    ["Người kể: ngôi thứ nhất — con dâu", true],
    ["- Người kể: ngôi thứ ba, kể về bà Năm", false],
    ["Người kể: ngôi 3", false],
    ["- biến cố", null],
  ])("%s → %s", (outline, expected) => {
    expect(lifeNarratorFirstPerson(outline)).toBe(expected);
  });
});

/** Câu tả nhân vật không chứa từ biến cố, dài đúng `chars` ký tự trở lên. */
const calmDescription = (chars: number) => {
  const sentence = "Bà Lành bảy mươi hai tuổi, dáng nhỏ nhắn, quen dậy sớm pha ấm trà mạn ngồi bên hiên.";
  return Array.from({ length: Math.ceil(chars / sentence.length) }, () => sentence).join(" ");
};
const INVITATION = "Mời quý vị cùng lắng nghe câu chuyện mang tên Tuổi già, giữ tiền phòng thân.";

describe("LIFE-STORY-NAME bodyEventIssues theo kiểu mở suy ngẫm", () => {
  const reflection = `${calmDescription(1000)} ${INVITATION} ${calmDescription(500)} Con dâu bỗng quát lên giữa nhà.`;

  it("kiểu suy ngẫm: 1300 ký tự đếm từ sau câu mời nghe → đạt", () => {
    expect(bodyEventIssues(reflection, OpeningStyle.RIVAL_REFLECTION)).toEqual([]);
  });

  it("không truyền kiểu (thoại gắt/trailer): vẫn đếm từ đầu thân → trượt", () => {
    expect(bodyEventIssues(reflection)).toHaveLength(1);
    expect(bodyEventIssues(reflection, OpeningStyle.RIVAL_QUOTE)).toHaveLength(1);
  });

  it("kiểu suy ngẫm nhưng sau câu mời nghe vẫn 1300 ký tự không biến cố → trượt", () => {
    const dull = `${calmDescription(300)} ${INVITATION} ${calmDescription(1500)}`;
    expect(bodyEventIssues(dull, OpeningStyle.RIVAL_REFLECTION)).toHaveLength(1);
  });

  it("kiểu suy ngẫm không có câu mời nghe → đếm từ đầu như cũ", () => {
    expect(bodyEventIssues(`${calmDescription(1500)} Bà bỗng quát.`, OpeningStyle.RIVAL_REFLECTION)).toHaveLength(1);
  });
});

describe("LIFE-STORY-NAME lifeTeaserIssues: thân đọc nguyên tiêu đề YouTube", () => {
  const title = "Con dâu bán bánh tét mẹ chồng gói rồi giữ hết tiền";
  const spoken = (name: string) => `${calmDescription(200)} ${INVITATION.replace("Tuổi già, giữ tiền phòng thân", name)} Con dâu bỗng quát lên giữa nhà. ${calmDescription(600)}`;
  const issuesOf = (name: string) => lifeTeaserIssues({ content: spoken(name), promise: { title, scene: "" }, openingStyle: OpeningStyle.RIVAL_REFLECTION });

  it("người dẫn đọc nguyên tiêu đề → có lỗi gửi biên tập", () => {
    expect(issuesOf(title).some((issue) => issue.includes("life.opening_issue_title_in_body"))).toBe(true);
  });

  it("người dẫn đọc tên truyện riêng → không lỗi tiêu đề", () => {
    expect(issuesOf("Tuổi già, giữ tiền phòng thân").some((issue) => issue.includes("life.opening_issue_title_in_body"))).toBe(false);
  });
});
