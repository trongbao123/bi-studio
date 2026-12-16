import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { Ai } from "./editor";
import { attachLifeTeaser, lifeTeaserPrompt, LIFE_TEASER_PROMPT_MAX_CHARS, readAloudBodyOpening } from "./life-teaser-step";
import { assembleLifeTeaser, splitLifeTeaser } from "./life-teaser";
import { lifePromiseOf } from "./life-promise";

/** Lexicon riêng cho test: mục ngắn hoặc từ chung, không phải lexicon thật. */
const TEST_LEXICON = {
  "life.teaser_conflict_terms": { list: ["quát", "tát", "đuổi", "ném"] },
  "life.teaser_turn_terms": { list: ["bỗng", "reo"] },
  "life.bridge_time_terms": { list: ["hôm ấy", "cái đêm", "mười năm trước"] },
  "life.bridge_cause_terms": { list: ["để hiểu", "kể lại", "bắt đầu từ"] },
  "life.bridge_stop_words": { list: ["tôi", "những", "nhưng"] },
};

beforeEach(() => installPromptPack({ ...buildFixturePack(), ...TEST_LEXICON }));
afterEach(() => installPromptPack(buildFixturePack()));

const PROMISE = lifePromiseOf({
  title: "Mẹ Chồng Đuổi Con Dâu Ra Khỏi Nhà Giữa Trưa Nắng",
  outline: "Người kể: con dâu, xưng tôi\nLời hứa: Mẹ chồng ném va li con dâu ra sân giữa trưa nắng, cả xóm đứng nhìn.",
});

const TEASER =
  "“Cút ra khỏi nhà tôi ngay!” Mẹ chồng tôi quát lên, ném chiếc va li của tôi xuống sân. Cả xóm đứng nhìn, còn chồng tôi thì cúi mặt, không nói nổi một lời bênh vợ. Tôi đứng giữa trời nắng gắt, tay run bần bật, nhìn cánh cổng sắt khép lại sau lưng.";
const BRIDGE = "Nhưng để hiểu vì sao tôi phải đứng ngoài cổng hôm ấy, phải kể lại từ cái đêm tôi về làm dâu nhà này.";
const filler = (count: number, tag: string) => Array.from({ length: count }, (_, i) => `Đoạn ${tag} số ${i} kể thêm một chi tiết về căn nhà cũ và buổi chiều ${i}.`);
const BODY = ["Tôi tên là Lan, năm nay 32 tuổi. Tôi làm dâu đã 10 năm. Bỗng có tiếng gõ cửa dồn dập vang lên giữa đêm khuya. “Ra khỏi nhà!”", ...filler(30, "đầu"), TEASER, ...filler(30, "cuối")].join("\n\n");

/** AI giả trả lần lượt các kết quả (hoặc ném lỗi) cho generateJson. */
function fakeAi(...replies: (unknown | Error)[]) {
  const generateJson = vi.fn(async ({ prompt }: { prompt: string }) => {
    const readAloud = prompt.startsWith("[life.teaser_read_aloud]");
    const scripted = replies[0];
    if (readAloud && !(scripted && typeof scripted === "object" && "bodyOpening" in scripted)) {
      const start = prompt.indexOf('{"trailer":');
      const end = prompt.indexOf('"}', start) + 2;
      return JSON.parse(prompt.slice(start, end));
    }
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return reply;
  });
  const ai = { generateJson, generateText: vi.fn() } as unknown as Ai;
  return { ai, generateJson };
}

const TRAILER = "“Ra khỏi nhà!” Bà đuổi Lan đi trước mặt cả họ. Lan 32 tuổi, chị vừa trải qua 10 năm làm dâu. " +
  "Hôm ấy mẹ chồng đặt chiếc va li xuống sân và gọi cả nhà tới chứng kiến. ".repeat(7) +
  "Vì sao bà lại trao chìa khóa cho Lan?";
const GOOD = { openingStyle: OpeningStyle.TRAILER, trailer: TRAILER, protagonist: "Lan", bridge: "Hôm nay Radio Đời mời quý vị nghe câu chuyện của Lan." };
const input = (ai: Ai, content = BODY) => ({ content, promise: PROMISE, narratorFirstPerson: true, channelName: "Radio Đời", ai });

describe("attachLifeTeaser — AC-4 bước teaser viết lời dẫn từ nội dung truyện", () => {
  it("đạt ngay lượt 1: ghép teaser + câu nối + thân sau khi Writer đọc lại", async () => {
    const { ai, generateJson } = fakeAi(GOOD);
    const result = await attachLifeTeaser(input(ai));
    expect(result.warning).toBeNull();
    expect(result.content).toBe(assembleLifeTeaser(TRAILER, GOOD.bridge, BODY));
    expect(generateJson).toHaveBeenCalledTimes(2);
    expect(generateJson.mock.calls[0][0]).toMatchObject({ job: "writer", tier: "quality" });
  });

  it("prompt có lời hứa khoá, thân truyện, yêu cầu nối về đầu truyện, ngôi kể", async () => {
    const { ai, generateJson } = fakeAi(GOOD);
    await attachLifeTeaser(input(ai));
    const { prompt } = generateJson.mock.calls[0][0] as { prompt: string };
    expect(prompt).toContain(PROMISE.title);
    expect(prompt).toContain(PROMISE.scene);
    expect(prompt).toContain("[life.teaser_step_prompt]");
    expect(prompt).toContain("[life.teaser_step_narrator_first]");
    expect(prompt).toContain("Bỗng có tiếng gõ cửa");
  });

  it("trailer thiếu tên trong thân → thử lại kèm lỗi máy rồi đạt", async () => {
    const { ai, generateJson } = fakeAi({ ...GOOD, protagonist: "Hồng" }, GOOD);
    const result = await attachLifeTeaser(input(ai));
    expect(result.warning).toBeNull();
    expect(generateJson).toHaveBeenCalledTimes(4);
    expect((generateJson.mock.calls[2][0] as { prompt: string }).prompt).toContain("[life.trailer_issue_name]");
  });

  it("chào sai kênh → thử lại với tên kênh đúng", async () => {
    const weak = { ...GOOD, bridge: "Đài Hoa Gạo mời quý vị nghe câu chuyện của Lan." };
    const { ai, generateJson } = fakeAi(weak, GOOD);
    const result = await attachLifeTeaser(input(ai));
    expect(result.warning).toBeNull();
    expect((generateJson.mock.calls[2][0] as { prompt: string }).prompt).toContain("[life.trailer_issue_transition]");
  });

  it("AI ném lỗi thường ở lượt 1 → tính là lượt trượt, lượt 2 đạt", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { ai } = fakeAi(new Error("503 overloaded"), GOOD);
    expect((await attachLifeTeaser(input(ai))).warning).toBeNull();
    warn.mockRestore();
  });

  it("trượt cả 3 lượt (1 + MAX_REWRITES 2) → warning 'Teaser: …', content giữ nguyên THÂN (không teaser dở)", async () => {
    const bad = { ...GOOD, bridge: "Ngắn quá." };
    const { ai, generateJson } = fakeAi(bad, bad, bad);
    const result = await attachLifeTeaser(input(ai));
    expect(generateJson).toHaveBeenCalledTimes(6);
    expect(result.warning).toMatch(/^Teaser: /);
    expect(result.warning).toContain("[life.trailer_issue_transition]");
    expect(result.content).toBe(BODY);
  });

  it("hết quota → ném QuotaExhaustedError, không nuốt", async () => {
    const { ai } = fakeAi(new QuotaExhaustedError("hết quota"));
    await expect(attachLifeTeaser(input(ai))).rejects.toBeInstanceOf(QuotaExhaustedError);
  });
});

describe("attachLifeTeaser — AC-5 idempotent: bóc teaser cũ trước khi gắn mới", () => {
  it("chạy 2 lần liên tiếp → vẫn đúng 1 teaser, thân không đổi", async () => {
    const first = await attachLifeTeaser(input(fakeAi(GOOD).ai));
    const second = await attachLifeTeaser(input(fakeAi(GOOD).ai, first.content));
    expect(second.content).toBe(first.content);
    const parts = splitLifeTeaser(second.content);
    expect(parts.body).toBe(BODY);
    expect(parts.teaser).toBe(TRAILER);
  });

  it("content đã có teaser cũ nhưng thân đổi làm teaser không còn trong thân, AI chọn đoạn khác → teaser cũ bị thay, không dồn 2 teaser", async () => {
    const stale = assembleLifeTeaser(TEASER, BRIDGE, BODY.replace(TEASER, "Một đoạn khác hẳn thay chỗ cao trào cũ."));
    const other = "“Anh nói thật đi, đã bao lâu rồi?” Tôi hỏi, giọng run lên. Chồng tôi im lặng rất lâu, rồi mới đặt chiếc điện thoại xuống bàn, đẩy về phía tôi mà không dám nhìn thẳng. Mẹ chồng tôi đứng sau lưng anh, mặt tái đi, tay bấu chặt vào thành ghế.";
    const body = BODY.replace(TEASER, `Một đoạn khác hẳn thay chỗ cao trào cũ.\n\n${other}`);
    const staleWithOther = assembleLifeTeaser(TEASER, BRIDGE, body.replace(TEASER, "Một đoạn khác hẳn thay chỗ cao trào cũ."));
    const { ai } = fakeAi(GOOD);
    const result = await attachLifeTeaser(input(ai, staleWithOther));
    expect(splitLifeTeaser(result.content).teaser).toBe(TRAILER);
    expect(splitLifeTeaser(result.content).body).toBe(body);
    expect(stale).not.toBe(result.content);
    expect(result.content).not.toContain(TEASER);
  });
});

describe("attachLifeTeaser — cắt thân quá dài (LIFE_TEASER_PROMPT_MAX_CHARS)", () => {
  it("thân dài hơn giới hạn → chỉ gửi AI phần cuối (nửa sau, nơi cao trào)", () => {
    const longBody = [`Bỗng có tiếng gõ cửa. ${"Đoạn đầu rất dài. ".repeat(LIFE_TEASER_PROMPT_MAX_CHARS / 10)}`, TEASER, ...filler(20, "cuối")].join("\n\n");
    const { prompt } = lifeTeaserPrompt({ body: longBody, promise: PROMISE, channelName: "Radio Đời", narratorFirstPerson: true });
    expect(prompt.length).toBeLessThan(LIFE_TEASER_PROMPT_MAX_CHARS + 20000);
    expect(prompt).toContain(TEASER);
  });
});

describe("attachLifeTeaser — review minor", () => {
  it("câu nối AI có dòng trống → chuẩn hoá thành một dòng, không làm vỡ ranh giới teaser/nối/thân", async () => {
    const { ai } = fakeAi({ ...GOOD, bridge: `Hôm nay Radio Đời xin mời quý vị\n\nlắng nghe câu chuyện của Lan.` });
    const result = await attachLifeTeaser(input(ai));
    const parts = splitLifeTeaser(result.content);
    expect(result.warning).toBeNull();
    expect(parts.bridge).not.toContain("\n");
    expect(parts.body).toBe(BODY);
  });

  it("C2 (thân) trượt thì đổi teaser không sửa được → chặn ngay, KHÔNG gọi AI, ghi lý do", async () => {
    const scene = Array.from({ length: 30 }, (_, i) => `Đoạn ${i} chỉ tả căn nhà cũ, mái ngói và cái sân gạch rêu phong.`);
    const { ai, generateJson } = fakeAi(GOOD);
    const result = await attachLifeTeaser(input(ai, [...scene, TEASER, ...scene].join("\n\n")));
    expect(generateJson).not.toHaveBeenCalled();
    expect(result.warning).toContain("[life.teaser_step_body_blocked]");
    expect(result.warning).toContain("[life.teaser_issue_body_event] 1300");
  });
});


it("lượt chấm lại phát hiện tuổi bị sửa dù tên và thời gian khác vẫn khớp", async () => {
  const stale = assembleLifeTeaser(TRAILER, GOOD.bridge, BODY.replace("32 tuổi", "42 tuổi"));
  const corrected = { ...GOOD, trailer: TRAILER.replace("32 tuổi", "42 tuổi") };
  const { ai, generateJson } = fakeAi(corrected);
  const result = await attachLifeTeaser(input(ai, stale));
  expect(generateJson).toHaveBeenCalledTimes(2);
  expect(splitLifeTeaser(result.content).teaser).toBe(corrected.trailer);
});

it("chấm lại thân cũ giới thiệu nhân vật ở ngôi thứ ba vẫn giữ trailer hợp lệ", async () => {
  const body = BODY.replace("Tôi tên là Lan", "Chị Lan");
  const greeting = { ...GOOD, bridge: "Radio Đời xin gửi tới quý vị câu chuyện hôm nay." };
  const first = await attachLifeTeaser(input(fakeAi(greeting).ai, body));
  expect(first.warning).toBeNull();
  const { ai, generateJson } = fakeAi();
  expect(await attachLifeTeaser({ ...input(ai, first.content), openingStyle: first.openingStyle })).toEqual(first);
  expect(generateJson).not.toHaveBeenCalled();
});

it("chấm lại đoạn trích cũ bằng luật chống lặp và ghi kiểu mới", async () => {
  const content = assembleLifeTeaser(TEASER, BRIDGE, BODY);
  const { ai, generateJson } = fakeAi(GOOD);
  const result = await attachLifeTeaser(input(ai, content));
  expect(result).toMatchObject({ content: assembleLifeTeaser(TRAILER, GOOD.bridge, BODY), openingStyle: "TRAILER", warning: null });
  expect(generateJson).toHaveBeenCalledTimes(2);
});


it("trailer cũ đúng câu chữ nhưng chưa có kiểu lưu phải lấy quyết định mới của Writer", async () => {
  const { ai, generateJson } = fakeAi(GOOD);
  const content = assembleLifeTeaser(TRAILER, GOOD.bridge, BODY);
  const result = await attachLifeTeaser(input(ai, content));
  expect(result).toMatchObject({ content, openingStyle: "TRAILER", warning: null });
  expect(generateJson).toHaveBeenCalledTimes(2);
});

it("chấm lại cảnh đối đầu đã lưu vẫn giữ bridge trống và nguyên thân", async () => {
  const content = assembleLifeTeaser("“Ra khỏi nhà!” Bà đuổi Lan ngay giữa sân.", "", BODY);
  const { ai, generateJson } = fakeAi();
  expect(await attachLifeTeaser({ ...input(ai, content), openingStyle: OpeningStyle.MID_SCENE })).toEqual({
    content, openingStyle: OpeningStyle.MID_SCENE, warning: null,
  });
  expect(generateJson).not.toHaveBeenCalled();
});

it("đọc thành tiếng qua Writer, chỉ thay phần đầu thân rồi kiểm lại bản ghép", async () => {
  const draftBody = readAloudBodyOpening(BODY);
  const revised = draftBody.replace("Tôi tên là Lan", "Tôi là Lan");
  const { ai, generateJson } = fakeAi(GOOD, { ...GOOD, bodyOpening: revised });
  const result = await attachLifeTeaser(input(ai));
  expect(generateJson).toHaveBeenCalledTimes(2);
  expect(generateJson.mock.calls[1][0]).toMatchObject({ job: "writer", tier: "quality", temperature: 0.4 });
  expect(generateJson.mock.calls[1][0].prompt).toContain(JSON.stringify(draftBody));
  expect(result.warning).toBeNull();
  expect(splitLifeTeaser(result.content).body).toBe(revised + BODY.slice(draftBody.length));
  expect(result.content).toContain(filler(30, "cuối").at(-1));
});

it("số mới ở cả trailer và thân đọc lại vẫn phải có bằng chứng trong bản nguồn", async () => {
  const bodyOpening = readAloudBodyOpening(BODY).replace("32 tuổi", "64 tuổi");
  const fabricated = { trailer: TRAILER.replace("32 tuổi", "64 tuổi"), bridge: GOOD.bridge, bodyOpening };
  const { ai, generateJson } = fakeAi(GOOD, fabricated, GOOD);
  const result = await attachLifeTeaser(input(ai));
  expect(result.warning).toBeNull();
  expect(generateJson.mock.calls[2][0].prompt).toContain("[life.trailer_issue_numbers]");
  expect(result.content).not.toContain("64 tuổi");
});

it("bản nghe so sánh dùng kiểu đã yêu cầu và cùng nhiệt độ ở cả hai lượt", async () => {
  const { ai, generateJson } = fakeAi({ ...GOOD, openingStyle: OpeningStyle.CLOCK }, GOOD);
  const result = await attachLifeTeaser({ ...input(ai), requiredOpeningStyle: OpeningStyle.TRAILER, temperature: 0.6 });
  expect(result).toMatchObject({ openingStyle: OpeningStyle.TRAILER, warning: null });
  expect(generateJson).toHaveBeenCalledTimes(3);
  for (const [request] of generateJson.mock.calls) {
    expect(request).toMatchObject({ temperature: 0.6, job: "writer" });
  }
});

it.each([
  "Tôi là Lan.",
  "Chị Hoa mang thai, chồng bảo về quê khám bệnh. " + readAloudBodyOpening(BODY),
  "Gia đình mang giấy thế chấp vay ngân hàng. " + readAloudBodyOpening(BODY),
])(
  "không cho bản đọc lại nuốt đoạn thân hoặc thêm sự kiện mới ngoài nguồn", async bodyOpening => {
    const falseRevision = { ...GOOD, bodyOpening };
    const { ai } = fakeAi(GOOD, falseRevision, GOOD, falseRevision, GOOD, falseRevision);
    const result = await attachLifeTeaser(input(ai));
    expect(result.warning).toContain("[life.read_aloud_issue_facts]");
    expect(result.content).toBe(BODY);
  },
);

it("thiếu ranh giới an toàn thì báo trước khi gọi Writer cho trailer", async () => {
  const body = "Bà đuổi Lan " + "ngay ".repeat(350);
  const { ai, generateJson } = fakeAi(GOOD);
  const result = await attachLifeTeaser({ ...input(ai, body), requiredOpeningStyle: OpeningStyle.TRAILER });
  expect(generateJson).not.toHaveBeenCalled();
  expect(result.warning).toContain("[life.read_aloud_issue_boundary]");
});


it.each([OpeningStyle.MID_SCENE, OpeningStyle.CLOCK])("thân có cụm bị cấm: kiểu cố định %s trả về thân nguyên vẹn sau một lượt", async style => {
  const content = "Mẹ bất ngờ bước vào. " + BODY;
  const { ai, generateJson } = fakeAi({ ...GOOD, openingStyle: style, trailer: "“Ra khỏi nhà!” Bà đuổi Lan.", bridge: "" });
  const result = await attachLifeTeaser({ ...input(ai, content), requiredOpeningStyle: style });
  expect(result.content).toBe(content);
  expect(result.warning).toContain("bất ngờ");
  expect(generateJson.mock.calls.length).toBeLessThanOrEqual(1);
});

it("thân còn sáo sau mở giữa cảnh: lượt kế yêu cầu trailer để sửa chính phần thân", async () => {
  const content = "Mẹ bất ngờ bước vào. " + BODY;
  const revision = readAloudBodyOpening(content).replace("bất ngờ ", "");
  const { ai, generateJson } = fakeAi(
    { ...GOOD, openingStyle: OpeningStyle.MID_SCENE, trailer: "“Ra khỏi nhà!” Bà đuổi Lan.", bridge: "" },
    GOOD, { ...GOOD, bodyOpening: revision },
  );
  const result = await attachLifeTeaser(input(ai, content));
  expect(generateJson.mock.calls[1][0].prompt).toContain("[life.trailer_style_request]");
  expect(result).toMatchObject({ warning: null, openingStyle: OpeningStyle.TRAILER });
});

it("giữ nguyên lượt thoại khi ranh giới 1300 rơi trong ngoặc kép và bảo toàn CRLF", () => {
  const complete = "Đoạn đầu vừa kể xong.";
  const quote = "“" + "Thưa mẹ. ".repeat(190) + "Con hiểu rồi.”";
  const body = complete + "\r\n\r\n" + quote;
  expect(readAloudBodyOpening(body)).toBe(complete);
  expect(body.slice(complete.length)).toBe("\r\n\r\n" + quote);
});

describe("LIFE-RIVAL-STYLE AC-3 bốn kiểu mở của đối thủ nằm trong thân", () => {
  const rivalBody = (head: string) => BODY.replace("Tôi tên là Lan, năm nay 32 tuổi.", `Tôi tên là Lan, năm nay 32 tuổi. ${head}`);
  const conflictBody = rivalBody("Mẹ chồng đuổi tôi ra khỏi nhà.");
  const questionBody = conflictBody.replace("Bỗng có tiếng gõ cửa", "Quý cô bác nghĩ sao, nên nhịn hay dạy lại một bài học? Bỗng có tiếng gõ cửa");

  it.each([
    [OpeningStyle.RIVAL_QUOTE, conflictBody],
    [OpeningStyle.RIVAL_CHANNEL_QUESTION, questionBody],
    [OpeningStyle.RIVAL_SHOCK_SUMMARY, conflictBody],
    [OpeningStyle.RIVAL_REFLECTION, conflictBody],
  ])("kiểu %s: không gọi AI trailer, giữ nguyên thân, trả đúng kiểu", async (style, body) => {
    const { ai, generateJson } = fakeAi();
    const result = await attachLifeTeaser({ ...input(ai, body), requiredOpeningStyle: style });
    expect(result).toEqual({ content: body, openingStyle: style, warning: null });
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("xung đột của tiêu đề xuất hiện sau 260 ký tự nhưng trong 75 giây đầu vẫn đạt", async () => {
    const body = rivalBody(`${"Căn nhà cũ nằm cuối ngõ. ".repeat(14)}Mẹ chồng đuổi tôi ra khỏi nhà.`);
    const { ai } = fakeAi();
    const result = await attachLifeTeaser({ ...input(ai, body), requiredOpeningStyle: OpeningStyle.RIVAL_SHOCK_SUMMARY });
    expect(result.warning).toBeNull();
  });

  it("75 giây đầu không có xung đột của tiêu đề thì bị chặn", async () => {
    const { ai } = fakeAi();
    const result = await attachLifeTeaser({ ...input(ai, rivalBody("")), requiredOpeningStyle: OpeningStyle.RIVAL_SHOCK_SUMMARY });
    expect(result.warning).toContain("[life.opening_issue_promise]");
  });

  it("kiểu hỏi khán giả mà thân không có câu hỏi thì bị chặn", async () => {
    const { ai, generateJson } = fakeAi();
    const result = await attachLifeTeaser({ ...input(ai, conflictBody), requiredOpeningStyle: OpeningStyle.RIVAL_CHANNEL_QUESTION });
    expect(result.warning).toContain("[life.opening_issue_rival_question]");
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("kiểu thoại gắt mà thân không có thoại ở đầu thì bị chặn", async () => {
    const body = conflictBody.replace("“Ra khỏi nhà!”", "Ra khỏi nhà.");
    const { ai } = fakeAi();
    const result = await attachLifeTeaser({ ...input(ai, body), requiredOpeningStyle: OpeningStyle.RIVAL_QUOTE });
    expect(result.warning).toContain("[life.opening_issue_rival_quote]");
  });
});
