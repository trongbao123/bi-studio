import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import {
  assembleLifeTeaser, bodyEventIssues, bridgeIssues, extractTeaserFromBody, hookIssues, lifeNarratorFirstPerson, lifeTeaserIssues, LIFE_BRIDGE_MAX_CHARS,
  LIFE_BRIDGE_MIN_CHARS, lifeConflictTerms, LIFE_LEAD_MAX_CHARS, LIFE_LEAD_MAX_SECONDS, LIFE_READING_CHARS_PER_SECOND, LIFE_SECOND_EVENT_CHARS, lifeTurnTerms, stripLifeMarkers, LIFE_TEASER_MAX_CHARS, LIFE_TEASER_MIN_CHARS, splitLifeTeaser, teaserMatchIssues,
} from "./life-teaser";
import { lifePromiseOf } from "./life-promise";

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

const PROMISE = lifePromiseOf({ title: "Mẹ Chồng Đuổi Con Dâu Ra Khỏi Nhà Giữa Trưa Nắng", outline: "" });

const TEASER =
  "“Cút ra khỏi nhà tôi ngay!” Mẹ chồng tôi quát lên, ném chiếc va li của tôi xuống sân. Cả xóm đứng nhìn, còn chồng tôi thì cúi mặt, không nói nổi một lời bênh vợ. Tôi đứng giữa trời nắng gắt, tay run bần bật, nhìn cánh cổng sắt khép lại sau lưng.";
const BRIDGE = "Nhưng để hiểu vì sao tôi phải đứng ngoài cổng hôm ấy, phải kể lại từ cái đêm tôi về làm dâu nhà này.";
const OPEN_EVENT = "Bỗng có tiếng gõ cửa dồn dập vang lên giữa đêm khuya.";

const filler = (count: number, tag: string) => Array.from({ length: count }, (_, i) => `Đoạn ${tag} số ${i} kể thêm một chi tiết về căn nhà cũ và buổi chiều ${i}.`);
const bodyWith = (teaser: string) => [OPEN_EVENT, ...filler(30, "đầu"), teaser, ...filler(30, "cuối")].join("\n\n");

/** Teaser đúng `length` ký tự: giữ câu đầu thật rồi đệm chữ cái cho đủ. */
const teaserOfLength = (length: number) => `${TEASER} ${TEASER} ${TEASER}`.slice(0, length - 1).concat(".");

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

describe("biên độ dài teaser 219/220/450/451 (LIFE_TEASER_*)", () => {
  const splitAt = (length: number) => {
    const teaser = teaserOfLength(length);
    expect(teaser).toHaveLength(length);
    return splitLifeTeaser(assembleLifeTeaser(teaser, BRIDGE, bodyWith(teaser))).teaser;
  };

  it.each([
    [LIFE_TEASER_MIN_CHARS - 1, false],
    [LIFE_TEASER_MIN_CHARS, true],
    [LIFE_TEASER_MAX_CHARS, true],
    [LIFE_TEASER_MAX_CHARS + 1, false],
  ])("teaser %i ký tự → nhận ra = %s", (length, recognized) => {
    expect(splitAt(length) !== null).toBe(recognized);
  });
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

  it("lifeTeaserIssues báo C4 khi thân đổi làm teaser không còn trong thân", () => {
    const issues = lifeTeaserIssues({ content: assembleLifeTeaser(TEASER, BRIDGE, body), promise: PROMISE, narratorFirstPerson: true });
    expect(issues.some((issue) => issue.includes("[life.teaser_issue_absent]"))).toBe(true);
  });
});

describe("teaser + nối ≤ 30 giây ở tốc độ đọc thật (review minor)", () => {
  it("lead dài hơn LIFE_LEAD_MAX_CHARS bị báo, kèm số giây ước", () => {
    const longBridge = `Nhưng để hiểu vì sao tôi phải đứng ngoài cổng hôm ấy, phải kể lại từ cái đêm tôi về làm dâu nhà này. ${"Tôi kể lại từ đầu. ".repeat(6)}`.slice(0, LIFE_BRIDGE_MAX_CHARS);
    const body = ["Bỗng có tiếng gõ cửa dồn dập giữa đêm.", ...Array.from({ length: 10 }, (_, i) => `Đoạn ${i} kể thêm chi tiết.`), TEASER].join("\n\n");
    const issues = lifeTeaserIssues({ content: `${TEASER}\n\n${longBridge}\n\n${body}`, promise: PROMISE, narratorFirstPerson: true });
    expect(TEASER.length + longBridge.length).toBeGreaterThan(LIFE_LEAD_MAX_CHARS);
    expect(issues.some((issue) => issue.includes("[life.teaser_issue_lead_over]"))).toBe(true);
  });

  it("giới hạn teaser/nối suy ra từ 30 giây × tốc độ đọc", () => {
    expect(LIFE_LEAD_MAX_CHARS).toBe(LIFE_LEAD_MAX_SECONDS * LIFE_READING_CHARS_PER_SECOND);
    expect(LIFE_TEASER_MAX_CHARS + LIFE_BRIDGE_MIN_CHARS).toBe(LIFE_LEAD_MAX_CHARS);
    expect(LIFE_TEASER_MIN_CHARS + LIFE_BRIDGE_MAX_CHARS).toBe(LIFE_LEAD_MAX_CHARS);
  });
});

describe("C4 teaserMatchIssues — teaser có thật trong thân", () => {
  it("trích nguyên văn từ giữa thân, có vai vế của lời hứa → đạt", () => {
    expect(teaserMatchIssues(TEASER, bodyWith(TEASER), PROMISE)).toEqual([]);
  });

  it("teaser bịa (không có trong thân) → trượt", () => {
    const invented = "“Ra khỏi đây ngay!” Ông chủ nhà thét lên, hất tung cả mâm cơm xuống nền gạch. Mọi người im phăng phắc, chỉ nghe tiếng bát vỡ loảng xoảng dưới chân, còn con dâu thì đứng chết lặng bên cửa bếp.";
    expect(teaserMatchIssues(invented, bodyWith(TEASER), PROMISE).some((i) => i.includes("[life.teaser_issue_absent]"))).toBe(true);
  });

  it("teaser lấy từ 10% đầu thân → trượt vì quá sớm", () => {
    const early = [TEASER, ...filler(60, "z")].join("\n\n");
    expect(teaserMatchIssues(TEASER, early, PROMISE).some((i) => i.includes("[life.teaser_issue_too_early]"))).toBe(true);
  });

  it("teaser không nhắc vai vế nào của lời hứa → trượt", () => {
    const noRole = "“Cút ngay!” Bà ta quát lên, ném chiếc va li xuống sân. Cả xóm đứng nhìn, không ai nói nổi một lời bênh vực. Tôi đứng giữa trời nắng gắt, tay run bần bật, nhìn cánh cổng sắt khép lại sau lưng, nghe tiếng khóa lách cách.";
    expect(teaserMatchIssues(noRole, bodyWith(noRole), { roles: ["mẹ chồng", "con dâu"] }).some((i) => i.includes("[life.teaser_issue_role]"))).toBe(true);
  });
});

describe("lifeTeaserIssues — C1–C4 trên content đã ghép", () => {
  const input = (content: string) => ({ content, promise: PROMISE, narratorFirstPerson: true as boolean | null });

  it("content đủ teaser + nối + thân đạt → rỗng", () => {
    expect(lifeTeaserIssues(input(assembleLifeTeaser(TEASER, BRIDGE, bodyWith(TEASER))))).toEqual([]);
  });

  it("chưa có teaser → một lỗi duy nhất", () => {
    expect(lifeTeaserIssues(input(bodyWith(TEASER)))).toHaveLength(1);
  });

  it("gom lỗi nhiều tiêu chí cùng lúc (nối thiếu mốc + thân mở đầu tả cảnh)", () => {
    const body = [OPENING_8, ...filler(30, "đầu"), TEASER, ...filler(30, "cuối")].join("\n\n");
    const bridge = "Mọi chuyện rồi cũng diễn ra như vậy thôi mà, chẳng ai ngờ tới điều đó, tôi nghĩ vậy.";
    const issues = lifeTeaserIssues(input(assembleLifeTeaser(TEASER, bridge, body)));
    expect(issues.length).toBeGreaterThanOrEqual(2);
  });
});

describe("extractTeaserFromBody — máy cắt teaser nguyên văn từ thân", () => {
  const body = bodyWith(TEASER);

  it("excerpt AI trả (lệch dấu câu/khoảng trắng) → teaser là câu trọn vẹn của thân", () => {
    const excerpt = TEASER.replace(/[“”]/g, '"').replace(/\s+/g, "  ").slice(0, 300);
    expect(extractTeaserFromBody(body, excerpt)).toBe(TEASER);
  });

  it("excerpt không có trong thân → null", () => {
    expect(extractTeaserFromBody(body, "Một đoạn hoàn toàn bịa đặt không có trong truyện nên không thể khớp được ở bất kỳ đâu hết cả.")).toBeNull();
  });

  it("câu đơn lẻ ngắn hơn LIFE_TEASER_MIN_CHARS được nới thêm câu kế tới khi đủ dài", () => {
    const sentences = ["Bà quát lên một tiếng giữa sân.", "Cả xóm đứng nhìn, không ai dám lên tiếng can ngăn bà ấy hết.", "Tôi cúi mặt, nước mắt rơi xuống nền gạch cũ, tay còn ôm chặt chiếc va li.", "Chồng tôi đứng im như tượng, không buồn ngẩng đầu lên nhìn vợ mình lấy một lần.", "Cánh cổng sắt khép lại sau lưng tôi."];
    const story = [...filler(30, "a"), sentences.join(" "), ...filler(30, "b")].join("\n\n");
    const teaser = extractTeaserFromBody(story, sentences[0]);
    expect(teaser).not.toBeNull();
    expect(teaser!.length).toBeGreaterThanOrEqual(LIFE_TEASER_MIN_CHARS);
    expect(teaser!.length).toBeLessThanOrEqual(LIFE_TEASER_MAX_CHARS);
    expect(teaser!.startsWith(sentences[0])).toBe(true);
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
