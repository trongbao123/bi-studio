import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  hasMisplacedChannelCta, bannedPhraseHits, centralObjects, firstSentences, lifeAntiTemplateRule, lifeAvoidBlock, lifeAvoidFromStories, lifeBannedPhrases, lifeClosingIssues, lifeNarratorRoleRule,
  lifeOpeningIssues, lifeOpeningLint, sharedOpeningNgrams, splitSentences,
} from "./life-anti-template";
import { lifeActs, lifeChapterPrompt, lifeOutlinePrompt, lifePacing, lifeThumbTextRule, lifeTitleRule } from "./life";
import { clearPromptPack, installPromptPack, PromptPackError } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import type { Chapter, Series } from "@/db/schema";
import { assembleLifeTeaser } from "./life-teaser";
import { lifeDirectionBrief } from "./life-direction";
import { lifeOpeningStyleFor, lifeRivalSample } from "./life-rival-opening";
import { OpeningStyle } from "./enums/OpeningStyle.enum";

const series = { title: "Kênh", bible: "bible", style: "", targetWords: 17000 } as unknown as Series;
const chapter = { number: 3, title: "Tiêu đề", outline: "- dàn ý" } as unknown as Chapter;

/** Bộ cụm giả cho test lint (không phải nội dung thật): kèm ca phản ví dụ khi dùng. */
const FAKE_LEXICON = {
  "life.banned_phrases": { list: ["cụm cấm một", "cụm cấm hai", "Cụm Cấm Ba"] },
  "life.opening_banned_phrases": { list: ["mở đầu cấm"] },
  "life.overused_objects": { list: ["vật quá tay", "đồ quá tay"] },
  "life.object_nouns": { list: ["vật mẫu", "thư mẫu", "chiếc hộp mẫu"] },
  "life.teaser_conflict_terms": { list: ["quát lên", "rung lên"] },
  "life.teaser_turn_terms": { list: ["bỗng", "tái đi"] },
};

beforeEach(() => {
  installPromptPack({ ...buildFixturePack(), ...FAKE_LEXICON });
});

afterEach(() => {
  installPromptPack(buildFixturePack());
});

describe("cụm bị cấm (chép từ ví dụ prompt)", () => {
  it("bắt từng cụm, không phân biệt hoa thường và dấu câu", () => {
    expect(bannedPhraseHits("Cụm cấm một.")).toEqual(["cụm cấm một"]);
    expect(bannedPhraseHits("CỤM, cấm hai!")).toEqual(["cụm cấm hai"]);
    expect(bannedPhraseHits("câu có cụm cấm ba ở giữa…")).toEqual(["Cụm Cấm Ba"]);
  });

  it("câu bình thường không dính", () => {
    expect(bannedPhraseHits("Chồng tôi đặt tờ giấy xuống bàn và không nhìn tôi.")).toEqual([]);
    expect(bannedPhraseHits("cụm cấm một phần thôi")).toEqual(["cụm cấm một"]);
    expect(bannedPhraseHits("cụm cấmmột dính liền")).toEqual([]);
  });

  it("danh sách cấm lấy từ kho prompt, độ dài đúng bằng pack", () => {
    expect(lifeBannedPhrases()).toHaveLength(FAKE_LEXICON["life.banned_phrases"].list.length);
  });

  it("AC-3 pack chưa nạp thì hàm đọc cụm cấm throw, không trả mảng rỗng", () => {
    clearPromptPack();
    expect(() => lifeBannedPhrases()).toThrow(PromptPackError);
  });
});

describe("LIFE-TRAILER-OPENING AC-2 radio introduction", () => {
  it("biên tập đầu thân bắt giọng bản tin, giữ cảnh có hành động qua từ điển cũ", () => {
    installPromptPack({ ...buildFixturePack(), ...FAKE_LEXICON, "life.teaser_turn_terms": { list: ["bất ngờ", "chết lặng"] } });
    const noEvent = lifeOpeningIssues("Bà bất ngờ đứng dậy.");
    expect(noEvent.join(" ")).toContain("bất ngờ");
    expect(noEvent.join(" ")).toContain("[life.teaser_issue_body_event]");
    expect(lifeOpeningIssues("Bà bất ngờ quát lên.").join(" ")).not.toContain("[life.teaser_issue_body_event]");
    expect(lifeOpeningIssues("Nghe tiếng gõ, tôi chết lặng.")).toEqual([]);
  });

  it("allows self introduction even when an older pack bans the identity phrase", () => {
    installPromptPack({ ...buildFixturePack(), ...FAKE_LEXICON, "life.opening_banned_phrases": { list: ["Tôi tên là", "Tôi năm nay"] } });
    const opening = "Tôi tên là Hà, 52 tuổi, quê xóm Đồi. Bỗng con trai quát lên đòi lại nhà.";
    expect(lifeOpeningIssues(opening)).toEqual([]);
  });
});

describe("trùng n-gram với mở đầu truyện trước", () => {
  const prev = "Ngày chôn chồng xong, tôi mới biết ông ấy còn một đứa con trai ba mươi tuổi. Nó đứng trước cổng nhà.";
  it("chép nguyên cụm ≥ 5 từ thì bị bắt", () => {
    const shared = sharedOpeningNgrams("Ngày chôn chồng xong, tôi mới biết bà ấy giấu một chuyện.", prev);
    expect(shared).toContain("ngày chôn chồng xong tôi");
  });

  it("hai mở đầu khác hẳn thì không trùng", () => {
    expect(sharedOpeningNgrams("Quyển sổ thử nằm dưới đáy túi áo con dâu.", prev)).toEqual([]);
  });

  it("chỉ xét 3 câu đầu: trùng ở câu thứ 4 không tính", () => {
    const late = `Một. Hai. Ba. ${prev}`;
    expect(sharedOpeningNgrams(late, prev)).toEqual([]);
  });

  it("lifeOpeningIssues giữ kiểm cụm chép và trùng truyện trước", () => {
    const issues = lifeOpeningIssues("Mở đầu cấm năm mươi tuổi. Ngày chôn chồng xong, tôi mới biết gì đó. Có cụm cấm một.", [prev]);
    expect(issues).toContain("[life.issue_banned_phrase] cụm cấm một");
    expect(issues.some((issue) => issue.startsWith("[life.issue_opening_intro]"))).toBe(false);
    expect(issues.some((x) => x.startsWith("[life.issue_opening_overlap] ngày chôn chồng xong tôi"))).toBe(true);
  });

  it("mở đầu sạch → không lỗi; lint theo bộ truyện dùng câu mở của truyện trước", () => {
    const avoid = lifeAvoidFromStories([{ title: "T1", content: prev }]);
    expect(lifeOpeningLint(avoid)("Chiếc đồng hồ thử rung lên giữa bữa cơm, và mặt chồng tôi tái đi.")).toEqual([]);
    expect(lifeOpeningLint(avoid)("Ngày chôn chồng xong, tôi mới biết điều khác. Bỗng có tiếng gõ cửa.")).toHaveLength(1);
  });
});

describe("danh sách 'không dùng lại' từ truyện cũ", () => {
  it("câu đầu: tách đúng cả khi dấu câu nằm trước ngoặc kép", () => {
    expect(splitSentences('Anh nói: "Thôi đi." Tôi im lặng. Rồi tôi đi.')).toHaveLength(3);
    expect(firstSentences("Một. Hai. Ba.", 2)).toBe("Một. Hai.");
  });

  it("đồ vật trung tâm: chỉ tính đồ vật được nhắc ≥ 3 lần, nhiều nhất trước", () => {
    const text = "Chiếc vật mẫu cũ. Vật mẫu ấy nặng. Tôi mở vật mẫu. Thư mẫu nằm trong. Thư mẫu cũ.";
    expect(centralObjects(text)).toEqual(["vật mẫu"]);
    expect(centralObjects("Không có gì nổi bật ở đây.")).toEqual([]);
  });

  it("lấy tối đa 10 truyện gần nhất, bỏ truyện rỗng", () => {
    const rows = Array.from({ length: 14 }, (_, i) => ({ title: `T${i}`, content: i === 5 ? "" : `Câu mở ${i}. Câu hai.` }));
    const avoid = lifeAvoidFromStories(rows);
    expect(avoid.stories).toHaveLength(10);
    expect(avoid.stories.at(-1)?.title).toBe("T13");
    expect(avoid.stories.some((s) => s.title === "T5")).toBe(false);
  });

  it("khối prompt: liệt kê đồ vật + câu mở đầu; rỗng khi chưa có truyện", () => {
    expect(lifeAvoidBlock(undefined)).toBe("");
    expect(lifeAvoidBlock({ stories: [] })).toBe("");
    const block = lifeAvoidBlock({ stories: [{ title: "T", objects: ["vật mẫu"], opening: "Mở đầu cũ." }] });
    expect(block.split("\n")).toEqual([
      "[life.avoid_header]",
      "[life.avoid_objects_line] vật mẫu",
      "[life.avoid_openings_header]",
      '  • "Mở đầu cũ."',
    ]);
  });

  it("khối prompt: đồ vật rỗng dùng nhãn thay thế; mô-típ quá tay chèn dòng nhắc kèm nhãn", () => {
    const stories = ["a", "b", "c"].map((title) => ({ title, objects: [], opening: "Mở.", motifs: ["hop"] }));
    const lines = lifeAvoidBlock({ stories }).split("\n");
    expect(lines[1]).toBe("[life.avoid_objects_line] (không có)");
    expect(lines[2]).toMatch(/^\[life\.avoid_motif_line\] .+/);
  });
});

describe("luật chống rập khuôn dựng từ kho prompt", () => {
  it("lifeAntiTemplateRule ghép 3 dòng, danh sách cụm/đồ vật bọc trong ngoặc kép và nối bằng dấu phẩy", () => {
    expect(lifeAntiTemplateRule().split("\n")).toEqual([
      '[life.anti_template_banned_line] "cụm cấm một", "cụm cấm hai", "Cụm Cấm Ba"',
      '[life.anti_template_objects_line] "vật quá tay", "đồ quá tay"',
      "[life.anti_template_free_line]",
    ]);
  });

  it("luật người kể lấy nguyên từ kho", () => {
    expect(lifeNarratorRoleRule()).toBe("[life.narrator_role_rule]");
  });

  it("lifeClosingIssues: trùng cụm 5 từ với đoạn kết cũ → một lỗi kèm cụm chung; khác hẳn → rỗng", () => {
    const previous = "Chiều hôm ấy tôi khóa cửa và bước đi không ngoảnh lại một lần nào.";
    expect(lifeClosingIssues(`Mưa. ${previous}`, [previous])).toHaveLength(1);
    expect(lifeClosingIssues("Cánh cổng khép lại chậm rãi.", [previous])).toEqual([]);
  });
});

describe("prompt chuyện đời không còn câu ví dụ nguyên văn và có luật chống rập khuôn", () => {
  const corpus = [...lifePacing(11000), lifeTitleRule(), lifeThumbTextRule()].join("\n");

  it("không câu ví dụ nào trong danh sách cấm xuất hiện trong khuôn mở đầu / nhịp / tiêu đề / thumbnail (trừ chỗ liệt kê để CẤM)", () => {
    expect(bannedPhraseHits(lifePacing(11000).join("\n"))).toEqual([]);
    expect(corpus).not.toMatch(/Câu thử cấm số một/);
    expect(corpus).not.toMatch(/Câu thử cấm số hai/);
    expect(corpus).not.toMatch(/Hộp Sắt Có Ảnh Người Đàn Bà Lạ/);
  });

  it("prompt viết truyện nêu cụm cấm, luật vai người kể và các câu mở / đồ vật của truyện gần đây", () => {
    const avoid = { stories: [{ title: "T", objects: ["lá thư"], opening: "Cánh cổng sập lại sau lưng tôi." }] };
    const p = lifeChapterPrompt(series, chapter, avoid).prompt;
    expect(p).toContain("[life.anti_template_banned_line]");
    expect(p).toContain("[life.narrator_role_rule]");
    expect(p).toContain("Cánh cổng sập lại sau lưng tôi.");
    expect(p).toContain("lá thư");
  });

  it("prompt dàn ý có danh sách tránh lặp, danh sách truyện đã có để không lặp khung tiêu đề và yêu cầu ghi người kể / đồ vật", () => {
    const avoid = { stories: [{ title: "T", objects: ["lá thư"], opening: "Cánh cổng sập lại sau lưng tôi." }] };
    const p = lifeOutlinePrompt(series, [{ number: 1, title: "Truyện 1" }], 2, { avoid }).prompt;
    expect(p).toContain("Cánh cổng sập lại sau lưng tôi.");
    expect(p).toContain("[life.outline_prompt]");
    expect(p).toContain("[life.narrator_role_rule]");
    expect(p).toContain("- Truyện 1");
  });

  it("dàn ý xoay quanh người gây xung đột: không ép đồ vật/bí mật trung tâm, giới hạn kiểu di vật, độ dài ~1 tiếng", () => {
    const p = lifeOutlinePrompt(series, [], 3).prompt;
    expect(p).not.toContain("Đồ vật / bí mật trung tâm");
    expect(p).not.toContain("1 tiếng 30");
    expect(p).toContain("[life.outline_prompt]");
    expect(p).toContain(lifeDirectionBrief());
  });

  it("mục tiêu cảm xúc của Writer là tức rồi giải toả, không còn 'NGHẸN'; HỒI 4 không mặc định bí mật hé lộ", () => {
    const { system, prompt } = lifeChapterPrompt(series, chapter);
    expect(system).toContain("[life.writer_system]");
    expect(system).not.toContain("NGHẸN");
    expect(prompt).not.toContain("1 tiếng 30");
    expect(lifeActs()[3]).toContain("[life.act_briefs#4]");
    expect(lifeActs()[3]).toContain("[life.act_names#4]");
  });

  it("không có avoid thì prompt vẫn dựng được (bản thủ công ở trang chương)", () => {
    expect(lifeChapterPrompt(series, chapter).prompt).not.toContain("[life.avoid_header]");
  });
});

/** Mở đầu kiểu video #8: hơn 1300 ký tự tả kho rơm, xe cũ, mâm cơm — không biến cố nào. */
const DESCRIPTIVE_OPENING = Array.from(
  { length: 14 },
  (_, i) => `Chiều ${i % 3 === 0 ? "ấy" : "đó"} nhà tôi có kho rơm ở góc vườn, chiếc xe cũ dựng cạnh hiên, và mâm cơm ${i} món nghi ngút khói trên chiếc chiếu hoa.`,
).join(" ");

describe("lifeOpeningIssues — C2 biến cố trong 1300 ký tự đầu thân (LIFE-OPENING-PROMISE AC-3)", () => {
  it("mở đầu kiểu #8 (tả cảnh, không biến cố) → có lỗi C2", () => {
    const issues = lifeOpeningIssues(DESCRIPTIVE_OPENING);
    expect(issues.some((issue) => issue.includes("1300"))).toBe(true);
  });

  it("có biến cố trong 1300 ký tự đầu → không lỗi C2", () => {
    const withEvent = `${DESCRIPTIVE_OPENING.slice(0, 500)} Bỗng ông hàng xóm quát lên ngoài cổng.`;
    expect(lifeOpeningIssues(withEvent)).toEqual([]);
  });

  it("lint theo bộ truyện cũng chặn mở đầu #8", () => {
    const lint = lifeOpeningLint({ stories: [] });
    expect(lint(DESCRIPTIVE_OPENING)).toHaveLength(1);
  });
});

describe("lifeAvoidFromStories — AC-9 'câu mở đầu' lấy từ THÂN, không từ teaser", () => {
  const teaser = "“Cút ra khỏi nhà tôi ngay!” Mẹ chồng tôi quát lên, ném chiếc va li của tôi xuống sân. Cả xóm đứng nhìn, còn chồng tôi thì cúi mặt, không nói nổi một lời bênh vợ. Tôi đứng giữa trời nắng gắt, tay run bần bật, nhìn cánh cổng sắt khép lại sau lưng.";
  const bridge = "Nhưng để hiểu vì sao tôi phải đứng ngoài cổng hôm ấy, phải kể lại từ cái đêm tôi về làm dâu nhà này.";
  const body = "Đêm đầu tiên về nhà chồng, tôi thức trắng. Trời mưa rả rích trên mái tôn.\n\nSáng ra mẹ chồng gọi tôi dậy từ rất sớm.";

  it("content có teaser (thân bị cắt nên teaser không còn trong đoạn đã nạp) → opening là câu đầu của thân", () => {
    const avoid = lifeAvoidFromStories([{ title: "T1", content: assembleLifeTeaser(teaser, bridge, body) }]);
    expect(avoid.stories[0].opening).toBe("Đêm đầu tiên về nhà chồng, tôi thức trắng. Trời mưa rả rích trên mái tôn.");
    expect(avoid.stories[0].opening).not.toContain("Cút ra khỏi nhà");
  });

  it("truyện cũ không có teaser → opening như trước", () => {
    const avoid = lifeAvoidFromStories([{ title: "T0", content: body }]);
    expect(avoid.stories[0].opening).toBe("Đêm đầu tiên về nhà chồng, tôi thức trắng. Trời mưa rả rích trên mái tôn.");
  });
});

describe("LIFE-RIVAL-STYLE AC-5 CTA đăng ký giữa truyện", () => {
  const cta = "Nếu quý vị thấy câu chuyện này chạm đến lòng mình, xin bấm đăng ký kênh để nghe tiếp.";
  const fill = (percent: number) => "Bà Lân ngồi lặng bên hiên nhà. ".repeat(percent * 4);
  const bodyCtaAt = (percent: number) => `${fill(percent)}${cta} ${fill(100 - percent)}`;

  it.each([55, 60, 65])("CTA ở %s% độ dài hợp lệ", percent => {
    expect(hasMisplacedChannelCta(bodyCtaAt(percent))).toBe(false);
  });

  it.each([0, 10, 90, 100])("CTA ở %s% độ dài bị chặn", percent => {
    expect(hasMisplacedChannelCta(bodyCtaAt(percent))).toBe(true);
  });

  it("không có CTA thì không lỗi", () => {
    expect(hasMisplacedChannelCta(fill(100))).toBe(false);
  });

  it("một CTA đúng chỗ cộng một CTA ở đầu vẫn bị chặn", () => {
    expect(hasMisplacedChannelCta(`${cta} ${bodyCtaAt(60)}`)).toBe(true);
  });
});

describe("LIFE-RIVAL-STYLE AC-2 prompt Writer mang kiểu mở được giao theo số chương", () => {
  it("prompt viết truyện có khối mở đối thủ đúng mẫu của chương", () => {
    const prompt = lifeChapterPrompt(series, chapter).prompt;
    expect(prompt).toContain("[life.rival_opening_block]");
    expect(prompt).toContain(lifeRivalSample(lifeOpeningStyleFor(chapter.number)));
  });
});

describe("LIFE-STORY-NAME cổng mở đầu theo kiểu và tiêu đề", () => {
  const calm = (chars: number) => Array.from({ length: Math.ceil(chars / 60) }, () => "Bà Lành ngồi bên hiên pha ấm trà mạn thật chậm rãi.").join(" ");
  const reflection = `${calm(1000)} Mời quý vị cùng lắng nghe câu chuyện mang tên Tuổi già giữ tiền phòng thân. ${calm(400)} Con dâu bỗng quát lên giữa nhà.`;

  it("kiểu suy ngẫm: biến cố sau câu mời nghe vẫn đạt", () => {
    expect(lifeOpeningIssues(reflection, [], OpeningStyle.RIVAL_REFLECTION)).toEqual([]);
    expect(lifeOpeningIssues(reflection).some((issue) => issue.includes("1300"))).toBe(true);
  });

  it("lint theo kiểu của chương và chặn mở đầu đọc nguyên tiêu đề", () => {
    const title = "Con dâu bán bánh tét mẹ chồng gói rồi giữ hết tiền";
    const lint = lifeOpeningLint({ stories: [] }, { title, style: OpeningStyle.RIVAL_REFLECTION });
    expect(lint(reflection)).toEqual([]);
    const reads = reflection.replace("Tuổi già giữ tiền phòng thân", title);
    expect(lint(reads).some((issue) => issue.includes("life.opening_issue_title_in_body"))).toBe(true);
  });
});
