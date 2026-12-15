import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import type { Chapter, Series } from "@/db/schema";
import { chapterPrompt } from "./prompts";
import { lifeActs, lifeChapterPrompt, lifeEnding } from "./life";
import { lifeAvoidBlock, type LifeAvoid } from "./life-anti-template";
import {
  currentLifeBible,
  lifeBibleNeeded,
  lifeBiblePrompt,
  lifeBibleSourceKey,
  lifeBibleText,
  lifeDirectionTropeHits,
  lifeDirectionsPrompt,
  lifeDirectionsSchema,
  lifeStoryBibleSchema,
  LIFE_BIBLE_TEXT_MAX_CHARS,
  lifeForbiddenTropes,
  pickLifeDirection,
  type LifeStoryBible,
  type LifeStoryBibleDraft,
  type LifeStoryDirection,
} from "./life-bible";

/** Từ khoá giả (ngắn) cho 14 mô-típ cấm theo thứ tự trong mã; mục không dùng là từ bịa. */
const TEST_TROPE_CUES = [
  "tkbenh1|tkbenh2",
  "tkthu1|tkthu2",
  "mất trí nhớ",
  "tkbi1|tkbi2",
  "tkdg1|tkdg2",
  "tkdanh1|tkdanh2",
  "tkgiau1|tkgiau2",
  "tkke1|tkke2",
  "tkdv1|tkdv2",
  "sau đám tang|lá thư",
  "tkdc1|tkdc2",
  "tktn1|tktn2",
  "tkstk1|tkstk2",
  "hy sinh thử",
];

beforeEach(() => {
  installPromptPack({ ...buildFixturePack(), "life.trope_cues": { list: TEST_TROPE_CUES } });
});

afterEach(() => installPromptPack(buildFixturePack()));

const TITLE = "Bà Mẹ Chồng Lặng Lẽ Rời Đi";
const OUTLINE = "Người kể: tôi — người con dâu\nĐồ vật / bí mật trung tâm: cuốn sổ nợ\n- Bà bị đuổi khỏi nhà.";

function direction(over: Partial<LifeStoryDirection> = {}): LifeStoryDirection {
  return {
    title: "Bà Mẹ Chồng Dám Đòi Lại Căn Nhà",
    logline: "Bà mẹ chồng bị con dâu đuổi, bà thuê luật sư đòi lại phần nhà đứng tên mình.",
    conflictAgent: "Con dâu Lan cắt điện nước, ép bà dọn đi để bán nhà.",
    motives: "Lan cần tiền trả nợ làm ăn; bà cần giữ nơi ở và phẩm giá.",
    protagonistGoal: "Giữ lại căn nhà và được con trai đứng về phía mình.",
    confrontations: ["Bữa cơm bị cắt phần", "Lan khoá cổng", "Bà báo tổ dân phố", "Họp gia đình"],
    protagonistAction: "Bà ghi âm lời Lan và nộp cho tổ hoà giải.",
    climax: "Họp gia đình: bà đưa bản ghi âm, Lan mất sự ủng hộ của chồng.",
    consequences: "Lan phải xin lỗi và trả tiền thuê phần nhà đã chiếm.",
    ending: "Bà ở lại nhà, bữa cơm lặng lẽ cuối truyện.",
    difference: "Không dùng di vật, xung đột xoay quanh bằng chứng và tổ hoà giải.",
    climaxMechanism: "mat-ung-ho",
    contentGroup: "me-chong-nang-dau",
    tropes: [],
    scores: { logic: 7, depth: 7, emotion: 7, surprise: 7 },
    ...over,
  };
}

function scoredLifeDirection(logic: number, depth: number, emotion: number, surprise: number, over: Partial<LifeStoryDirection> = {}) {
  return direction({ scores: { logic, depth, emotion, surprise }, ...over });
}

function validDraft(): LifeStoryBibleDraft {
  const character = (name: string) => ({
    name,
    role: "nhân vật",
    want: "được tôn trọng",
    need: "được điều thử",
    fear: "bị bỏ rơi",
    flaw: "sĩ diện",
    past: "nghèo khó",
    hidden: "một khoản nợ",
    moralLimit: "không lừa người nghèo",
    hardChoice: "chọn giữa mẹ và vợ",
  });
  return {
    characters: [character("Bà Năm"), character("Lan")],
    relationships: [{ a: "Bà Năm", b: "Lan", nature: "mẹ chồng - con dâu" }],
    timeline: [{ when: "20 năm trước", event: "Ông Tư vay nợ" }],
    facts: ["Khoản nợ là có thật"],
    whoKnowsWhat: [{ character: "Bà Năm", knows: "toàn bộ khoản nợ" }],
    secrets: [{ secret: "Khoản nợ của chồng", holder: "Bà Năm", revealAct: 4 }],
    clues: [{ clue: "Tờ giấy ố vàng", plantAct: 2, revealAct: 4 }],
    twists: [
      { twist: "Nợ là của ông Tư", setupAct: 1, revealAct: 4 },
      { twist: "Bà tự nguyện gánh", setupAct: 2, revealAct: 4 },
      { twist: "Người cho vay đã mất", setupAct: 3, revealAct: 5 },
    ],
    acts: [1, 2, 3, 4, 5].map((act) => ({ act, goal: `mục tiêu hồi ${act}`, events: [1, 2, 3].map(n => `sự việc ${n} hồi ${act}`) })),
    conflict: { agent: "Lan, con dâu", action: "cắt điện nước", motive: "sợ nợ", benefit: "bán nhà", weakness: "phụ thuộc chồng", consequence: "bà mất chỗ ở", response: "bà ghi âm và đi hoà giải" },
    climaxMechanism: "mat-ung-ho",
    contentGroup: "me-chong-nang-dau",
  };
}

describe("lifeStoryBibleSchema — ràng buộc refine (AC-3)", () => {
  it("bible đúng 5 hồi, 3 bước ngoặt cài trước, 8 nhân vật có điểm yếu → parse OK", () => {
    const draft = validDraft();
    draft.characters = Array.from({ length: 8 }, (_, i) => ({ ...draft.characters[0], name: `Người ${i}` }));
    expect(lifeStoryBibleSchema.safeParse(draft).success).toBe(true);
  });

  it("chỉ 4 hồi → lỗi", () => {
    const draft = validDraft();
    draft.acts = draft.acts.slice(0, 4);
    expect(lifeStoryBibleSchema.safeParse(draft).success).toBe(false);
  });

  it("chỉ 2 bước ngoặt → lỗi", () => {
    const draft = validDraft();
    draft.twists = draft.twists.slice(0, 2);
    expect(lifeStoryBibleSchema.safeParse(draft).success).toBe(false);
  });

  it("bước ngoặt cài cùng hồi với hồi lộ (setupAct = revealAct) → lỗi", () => {
    const draft = validDraft();
    draft.twists[0] = { twist: "x", setupAct: 4, revealAct: 4 };
    expect(lifeStoryBibleSchema.safeParse(draft).success).toBe(false);
  });

  it("đủ 5 hồi nhưng số hồi trùng (1,1,2,2,3) → lỗi", () => {
    const draft = validDraft();
    draft.acts = [1, 1, 2, 2, 3].map((act, i) => ({ ...draft.acts[i], act }));
    expect(lifeStoryBibleSchema.safeParse(draft).success).toBe(false);
  });

  it("9 nhân vật → lỗi", () => {
    const draft = validDraft();
    draft.characters = Array.from({ length: 9 }, (_, i) => ({ ...draft.characters[0], name: `Người ${i}` }));
    expect(lifeStoryBibleSchema.safeParse(draft).success).toBe(false);
  });

  it("chỉ 1 nhân vật → lỗi", () => {
    const draft = validDraft();
    draft.characters = draft.characters.slice(0, 1);
    expect(lifeStoryBibleSchema.safeParse(draft).success).toBe(false);
  });

  it("nhân vật không có điểm yếu → lỗi", () => {
    const draft = validDraft();
    draft.characters[1] = { ...draft.characters[1], flaw: "" };
    expect(lifeStoryBibleSchema.safeParse(draft).success).toBe(false);
  });

  it("manh mối gieo SAU hồi lộ (plantAct > revealAct) → lỗi", () => {
    const draft = validDraft();
    draft.clues[0] = { clue: "x", plantAct: 5, revealAct: 3 };
    expect(lifeStoryBibleSchema.safeParse(draft).success).toBe(false);
  });

  it("manh mối gieo đúng hồi lộ (plantAct = revealAct) vẫn hợp lệ", () => {
    const draft = validDraft();
    draft.clues[0] = { clue: "x", plantAct: 4, revealAct: 4 };
    expect(lifeStoryBibleSchema.safeParse(draft).success).toBe(true);
  });

  it("chuỗi vượt trần ký tự → lỗi (output AI không tin cậy)", () => {
    const draft = validDraft();
    draft.facts = ["x".repeat(5000)];
    expect(lifeStoryBibleSchema.safeParse(draft).success).toBe(false);
  });
});

const FIVE_MECHANISMS = ["phan-khang", "tu-thua", "tu-bo-loi-ich", "vi-the-moi", "mat-ung-ho"];

describe("lifeDirectionsSchema", () => {
  it("đúng 5 hướng, điểm 1–10 → OK; 4 hướng hoặc điểm 11 → lỗi", () => {
    const five = FIVE_MECHANISMS.map((climaxMechanism) => direction({ climaxMechanism }));
    expect(lifeDirectionsSchema.safeParse({ directions: five }).success).toBe(true);
    expect(lifeDirectionsSchema.safeParse({ directions: five.slice(0, 4) }).success).toBe(false);
    expect(lifeDirectionsSchema.safeParse({ directions: [scoredLifeDirection(11, 7, 7, 7), ...five.slice(1)] }).success).toBe(false);
  });
});

describe("pickLifeDirection (AC-2)", () => {
  it("lấy hướng có tổng 4 trục cao nhất", () => {
    const picked = pickLifeDirection([scoredLifeDirection(5, 5, 5, 5), scoredLifeDirection(9, 8, 7, 6), scoredLifeDirection(6, 6, 6, 6)]);
    expect(picked.index).toBe(1);
    expect(picked.total).toBe(30);
  });

  it("hoà tổng: ưu tiên logic cao hơn, rồi chiều sâu, rồi số thứ tự nhỏ", () => {
    expect(pickLifeDirection([scoredLifeDirection(6, 8, 8, 8), scoredLifeDirection(8, 8, 8, 6)]).index).toBe(1);
    expect(pickLifeDirection([scoredLifeDirection(8, 6, 8, 8), scoredLifeDirection(8, 8, 8, 6)]).index).toBe(1);
    expect(pickLifeDirection([scoredLifeDirection(7, 7, 7, 7), scoredLifeDirection(7, 7, 7, 7), scoredLifeDirection(7, 7, 7, 7)]).index).toBe(0);
  });

  it("loại hướng tự khai mô-típ cấm dù điểm cao hơn", () => {
    const dirty = scoredLifeDirection(10, 10, 10, 10, { tropes: [lifeForbiddenTropes()[0].id] });
    const clean = scoredLifeDirection(5, 5, 5, 5);
    expect(pickLifeDirection([dirty, clean]).index).toBe(1);
  });

  it("loại hướng có từ khoá mô-típ cấm trong chính nội dung", () => {
    const dirty = scoredLifeDirection(10, 10, 10, 10, { logline: "Bà mất trí nhớ rồi mới nhớ ra con dâu." });
    const clean = scoredLifeDirection(5, 5, 5, 5);
    expect(pickLifeDirection([dirty, clean]).index).toBe(1);
  });

  it("loại hướng bí mật hé lộ qua di vật/lá thư sau tang và hướng hy sinh thử; hướng đối đầu trực tiếp không bị loại", () => {
    const relic = scoredLifeDirection(10, 10, 10, 10, { logline: "Sau đám tang, con dâu tìm thấy lá thư cũ trong quyển sổ cũ của mẹ." });
    const silent = scoredLifeDirection(10, 10, 10, 10, { logline: "Người cha hy sinh thử suốt ba chục năm." });
    const confront = scoredLifeDirection(5, 5, 5, 5, { logline: "Bà mẹ bị con dâu đuổi, bà đứng ra đòi lại căn nhà trước cả họ." });
    expect(lifeDirectionTropeHits(relic)).toContain("bi-mat-sau-tang");
    expect(lifeDirectionTropeHits(silent)).toContain("hy-sinh-am-tham");
    expect(lifeDirectionTropeHits(confront)).toEqual([]);
    expect(pickLifeDirection([relic, silent, confront]).index).toBe(2);
  });

  it("cả 5 hướng dính mô-típ cấm → vẫn chọn hướng tổng cao nhất", () => {
    const tropes = [lifeForbiddenTropes()[0].id];
    const five = [4, 9, 5, 6, 7].map((n) => scoredLifeDirection(n, n, n, n, { tropes }));
    expect(pickLifeDirection(five).index).toBe(1);
  });

  it("danh sách rỗng → ném lỗi rõ ràng", () => {
    expect(() => pickLifeDirection([])).toThrow();
  });
});

describe("lifeBibleSourceKey / currentLifeBible (AC-12)", () => {
  it("ổn định, khác nhau khi đổi tiêu đề hoặc dàn ý, không phân biệt NFC/NFD", () => {
    expect(lifeBibleSourceKey(TITLE, OUTLINE)).toBe(lifeBibleSourceKey(TITLE, OUTLINE));
    expect(lifeBibleSourceKey(TITLE, OUTLINE)).not.toBe(lifeBibleSourceKey(`${TITLE} 2`, OUTLINE));
    expect(lifeBibleSourceKey(TITLE, OUTLINE)).not.toBe(lifeBibleSourceKey(TITLE, `${OUTLINE}\n- thêm`));
    expect(lifeBibleSourceKey(TITLE.normalize("NFD"), OUTLINE.normalize("NFD"))).toBe(lifeBibleSourceKey(TITLE, OUTLINE));
  });

  const stored = (key: string): LifeStoryBible => ({ ...validDraft(), sourceKey: key });

  it("trả bible khi sourceKey khớp tiêu đề + dàn ý hiện tại", () => {
    const bible = stored(lifeBibleSourceKey(TITLE, OUTLINE));
    expect(currentLifeBible({ title: TITLE, outline: OUTLINE, storyBible: bible })).toBe(bible);
  });

  it("retains the graded plan for its audited public title until the title or outline changes", () => {
    const auditedTitle = "Bà Giữ Sổ Đỏ";
    const bible = { ...stored(lifeBibleSourceKey(TITLE, OUTLINE)), publicationTitle: { planTitle: TITLE, auditedTitle } };
    const chapter = { title: auditedTitle, outline: OUTLINE, storyBible: bible };
    expect(currentLifeBible(chapter)).toBe(bible);
    expect(currentLifeBible({ ...chapter, title: TITLE })).toBeNull();
    expect(currentLifeBible({ ...chapter, outline: OUTLINE + " thêm sự kiện" })).toBeNull();
    const wrongPlan = { ...bible, publicationTitle: { planTitle: "Kế hoạch khác", auditedTitle } };
    expect(currentLifeBible({ ...chapter, storyBible: wrongPlan })).toBeNull();
  });

  it("sourceKey lệch (chủ kênh sửa dàn ý) hoặc không có bible → null", () => {
    const old = stored(lifeBibleSourceKey(TITLE, OUTLINE));
    expect(currentLifeBible({ title: TITLE, outline: `${OUTLINE}\n- sửa`, storyBible: old })).toBeNull();
    expect(currentLifeBible({ title: TITLE, outline: OUTLINE, storyBible: null })).toBeNull();
  });
});

describe("lifeBibleNeeded: truyện mới luôn qua Architect", () => {
  const stored = (key: string): LifeStoryBible => ({ ...validDraft(), sourceKey: key });

  it("lượt start luôn qua cổng dựng hồ sơ; lượt continue/finish dựng bù khi chương chưa có hồ sơ còn hiệu lực", () => {
    const withBible = { title: TITLE, outline: OUTLINE, storyBible: stored(lifeBibleSourceKey(TITLE, OUTLINE)) };
    const withoutBible = { title: TITLE, outline: OUTLINE, storyBible: null };
    expect(lifeBibleNeeded("start", withBible)).toBe(true);
    expect(lifeBibleNeeded("continue", withoutBible)).toBe(true);
    expect(lifeBibleNeeded("finish", withoutBible)).toBe(true);
    expect(lifeBibleNeeded("continue", withBible)).toBe(false);
    expect(lifeBibleNeeded("continue", { ...withBible, outline: `${OUTLINE}\n- sửa` })).toBe(true);
  });
});

describe("lifeBibleText", () => {
  const bible: LifeStoryBible = { ...validDraft(), sourceKey: "k" };

  it("dựng chữ có đủ các mục chính cho Writer/Doctor", () => {
    const text = lifeBibleText(bible);
    expect(text).toContain("Bà Năm");
    expect(text).toContain("Nợ là của ông Tư");
    expect(text).toContain("Tờ giấy ố vàng");
    expect(text).toContain("mục tiêu hồi 5");
  });

  it("vượt trần ký tự thì cắt ở LIFE_BIBLE_TEXT_MAX_CHARS", () => {
    const fat: LifeStoryBible = { ...bible, facts: Array.from({ length: 15 }, () => "y".repeat(1000)) };
    expect(lifeBibleText(fat).length).toBeLessThanOrEqual(LIFE_BIBLE_TEXT_MAX_CHARS);
  });
});

describe("prompt Architect (AC-13)", () => {
  const avoid: LifeAvoid = { stories: [{ title: "Truyện cũ", objects: ["chiếc ví"], opening: "Câu mở đầu đã dùng rồi." }] };
  const input = { title: TITLE, outline: OUTLINE, number: 3, avoid };

  function expectCommonContext(prompt: string) {
    expect(prompt).toContain(lifeEnding(3));
    for (const act of lifeActs()) expect(prompt).toContain(act);
    expect(prompt).toContain("Người kể: tôi — người con dâu");
    expect(prompt).toContain(lifeAvoidBlock(avoid));
    for (const trope of lifeForbiddenTropes()) expect(prompt).toContain(trope.label);
    expect(prompt).toContain(TITLE);
  }

  it("lượt 1 (5 hướng): có kiểu kết, khung hồi, người kể, đồ vật đã dùng, mô-típ cấm, ràng buộc 5 hướng", () => {
    const { prompt } = lifeDirectionsPrompt(input);
    expectCommonContext(prompt);
    expect(prompt).toContain("[life.directions_prompt]");
  });

  it("lượt 2 (bible): ngoài ngữ cảnh chung còn có hướng đã chọn và ràng buộc refine 5 hồi, 3 bước ngoặt, setup < reveal", () => {
    const { prompt } = lifeBiblePrompt({ ...input, direction: direction({ logline: "LOGLINE-ĐÃ-CHỌN" }) });
    expectCommonContext(prompt);
    expect(prompt).toContain("LOGLINE-ĐÃ-CHỌN");
    expect(prompt).toContain("[life.bible_prompt]");
  });

  it("không có avoid thì không chèn khối đồ vật đã dùng", () => {
    expect(lifeDirectionsPrompt({ ...input, avoid: undefined }).prompt).not.toContain("KHÔNG DÙNG LẠI");
  });
});

describe("prompt Writer có/không hồ sơ (AC-4, AC-5)", () => {
  const series = { title: "Kênh", bible: "bible kênh", style: "", targetWords: 11000, genre: "Chuyện đời" } as unknown as Series;
  const chapter = { id: 1, number: 3, title: TITLE, outline: OUTLINE, storyBible: null } as unknown as Chapter;
  const OLD_PLAN_LINE = "[life.self_plan_line]";

  it("không có hồ sơ: giữ nguyên dòng tự lên 5 hồi, không có khối HỒ SƠ TRUYỆN", () => {
    const p = lifeChapterPrompt(series, chapter);
    expect(p.prompt).toContain(OLD_PLAN_LINE);
    expect(p.prompt).not.toContain("[life.bible_block]");
  });

  it("có hồ sơ: có khối HỒ SƠ TRUYỆN kèm lời nhắc 'chỉ là hồ sơ', không còn dòng tự lên, system giữ nguyên", () => {
    const without = lifeChapterPrompt(series, chapter);
    const withBible = lifeChapterPrompt(series, chapter, undefined, "NỘI-DUNG-HỒ-SƠ");
    expect(withBible.system).toBe(without.system);
    expect(withBible.prompt).toContain("[life.bible_block]");
    expect(withBible.prompt).toContain("NỘI-DUNG-HỒ-SƠ");
    expect(withBible.prompt).toContain("[life.bible_plan_line]");
    expect(withBible.prompt).not.toContain(OLD_PLAN_LINE);
  });

  it("chapterPrompt dùng bible của chương khi sourceKey khớp, bỏ khi lệch", () => {
    const bible: LifeStoryBible = { ...validDraft(), sourceKey: lifeBibleSourceKey(TITLE, OUTLINE) };
    const matched = chapterPrompt(series, [], { ...chapter, storyBible: bible });
    expect(matched.prompt).toContain("[life.bible_block]");
    expect(matched.prompt).toContain("Tờ giấy ố vàng");
    const stale = chapterPrompt(series, [], { ...chapter, storyBible: { ...bible, sourceKey: "cu" } });
    expect(stale.prompt).not.toContain("[life.bible_block]");
    expect(stale.prompt).toContain(OLD_PLAN_LINE);
  });
});
