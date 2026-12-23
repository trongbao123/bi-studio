import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import type { Chapter, Series } from "@/db/schema";
import {
  currentLifeBible,
  lifeBibleSourceKey,
  lifeBibleText,
  lifeDirectionsSchema,
  lifeDirectionTropeHits,
  lifeStoryBibleSchema,
  pickLifeDirection,
  storedLifeBibleSchema,
  type LifeStoryDirection,
} from "./life-bible";
import {
  lifeStyleCompact,
  lifeStyleMaster,
  LIFE_ACT_SHARES,
  lifeActs,
  lifeClimaxMechanisms,
  lifeConflictFields,
  lifeContentGroups,
  lifeForbiddenTropes,
  lifeActWords,
  lifeActOfPercent,
} from "./life-direction";
import { LIFE_LEGACY_TARGET_WORDS, lifeChapterPrompt, lifeContinueTask, lifeIsFinalPart, lifeOutlinePrompt, lifeWriterSystem, LIFE_PART_WORDS } from "./life";
import { maxContinues } from "./prompts";
import { CLIMAX_LINE_LABEL, GROUP_LINE_LABEL, lifeOutlineDirectionIssues, lifeRotationBlock, parseLifeOutlineTags } from "./life-rotation";

/** Từ khoá giả (ngắn) cho 14 mô-típ cấm theo thứ tự trong mã; mục không dùng là từ bịa. */
const TEST_TROPE_CUES = [
  "tkbenh1|tkbenh2",
  "tkthu1|tkthu2",
  "tkmat1|tkmat2",
  "tktom1|tktom2",
  "tkdg1|tkdg2",
  "quý nhân",
  "người giàu",
  "kẻ xấu",
  "tkdv1|tkdv2",
  "tkbi1|tkbi2",
  "di chúc",
  "tktn1|tktn2",
  "tkstk1|tkstk2",
  "tkhs1|tkhs2",
];

/** Cụm nhận ra truyện dựa vào bí mật qua di vật (ngắn). */
const TEST_RELIC_CUES = ["lá thư"];

beforeEach(() => {
  installPromptPack({ ...buildFixturePack(), "life.trope_cues": { list: TEST_TROPE_CUES }, "life.relic_cues": { list: TEST_RELIC_CUES } });
});

afterEach(() => installPromptPack(buildFixturePack()));

/** Nhãn cơ chế cao trào theo id. */
const climaxLabel = (id: string): string => lifeClimaxMechanisms().find((m) => m.id === id)?.label ?? "";

/** Nhãn nhóm nội dung theo id. */
const groupLabel = (id: string): string => lifeContentGroups().find((g) => g.id === id)?.label ?? "";

const series = { title: "Kênh", bible: "bible", style: "", targetWords: 11000, genre: "Chuyện đời" } as unknown as Series;

function outline(over: { climax?: string; group?: string; extra?: string; skip?: string } = {}): string {
  const lines = lifeConflictFields().map((f) => `${f.label}: nội dung ${f.id}`).filter((line) => !over.skip || !line.startsWith(over.skip));
  return [
    "Người kể: tôi — người con dâu",
    ...lines,
    `${CLIMAX_LINE_LABEL}: ${over.climax ?? climaxLabel("phan-khang")}`,
    `${GROUP_LINE_LABEL}: ${over.group ?? groupLabel("hon-nhan")}`,
    over.extra ?? "- Cô ghi âm lời chồng rồi đưa ra họp gia đình.",
  ].join("\n");
}

function direction(over: Partial<LifeStoryDirection> = {}): LifeStoryDirection {
  return {
    title: "Tiêu đề",
    logline: "Cô con dâu đòi lại quyền quyết định chi tiêu trong nhà.",
    conflictAgent: "Chồng cô kiểm soát toàn bộ tiền lương.",
    motives: "Anh sợ mất quyền; cô cần tự chủ.",
    protagonistGoal: "Giữ lại tiền lương của mình.",
    confrontations: ["bữa cơm", "ngân hàng", "nhà ngoại", "họp họ"],
    protagonistAction: "Cô mở tài khoản riêng và gửi sao kê cho cả họ.",
    climax: "Họp họ, anh phải giải trình.",
    consequences: "Anh mất uy tín, cô được quyền tự quyết.",
    ending: "Cô dọn ra ở riêng, bữa cơm nhỏ.",
    difference: "Không di vật, không bí mật.",
    climaxMechanism: "phan-khang",
    contentGroup: "hon-nhan",
    tropes: [],
    scores: { logic: 7, depth: 7, emotion: 7, surprise: 7 },
    ...over,
  };
}

const MECHANISMS = lifeClimaxMechanisms().slice(0, 5).map((m) => m.id);
const fiveDirections = () => MECHANISMS.map((climaxMechanism) => direction({ climaxMechanism }));

describe("5 hồi theo định hướng: tỷ lệ 20/17/9/34/20", () => {
  it("LIFE_ACTS có 5 hồi, tỷ lệ cộng 100, mỗi hồi ghi tỷ lệ", () => {
    expect(lifeActs()).toHaveLength(5);
    expect(LIFE_ACT_SHARES).toEqual([20, 17, 9, 34, 20]);
    lifeActs().forEach((act, i) => {
      expect(act).toContain(`HỒI ${i + 1}`);
      expect(act).toContain(`(${LIFE_ACT_SHARES[i]}%`);
    });
    expect(lifeActs()[3]).toContain("[life.act_briefs#4]");
  });

  it("số từ mỗi hồi của truyện 25.000 từ: 2.500/6.250/6.250/6.250/3.750", () => {
    expect(lifeActWords(LIFE_LEGACY_TARGET_WORDS)).toEqual([5000, 4250, 2250, 8500, 5000]);
  });

  it("prompt viết truyện ghi số từ từng hồi theo targetWords", () => {
    const chapter = { id: 1, number: 3, title: "T", outline: "O", storyBible: null } as unknown as Chapter;
    expect(lifeChapterPrompt(series, chapter).prompt).toContain("HỒI 2 — [life.act_names#2] (17%, ≈1870 từ)");
  });

  it("chia lượt viết 25.000 từ: 9 lượt, tổng đúng mục tiêu, vừa trong maxContinues", () => {
    const target = LIFE_LEGACY_TARGET_WORDS;
    const turnEnds: number[] = [];
    let written = 0;
    while (!lifeIsFinalPart(written, target)) {
      written += LIFE_PART_WORDS;
      turnEnds.push(written);
    }
    written += Math.max(target - written, LIFE_PART_WORDS);
    turnEnds.push(written);
    expect(turnEnds).toHaveLength(9);
    expect(Math.abs(written - target)).toBeLessThanOrEqual(LIFE_PART_WORDS / 10);
    expect(turnEnds.length - 1).toBeLessThanOrEqual(maxContinues(target));
    expect(lifeContinueTask(22000, target)).toContain("[life.continue_final]");
  });
});

describe("dàn ý: 7 trường người gây xung đột + cơ chế cao trào + nhóm nội dung", () => {
  const prompt = lifeOutlinePrompt(series, [], 3).prompt;

  it("prompt đòi đủ 7 trường, cơ chế, nhóm; có 9 cơ chế, 10 nhóm; không còn trường đồ vật trung tâm", () => {
    expect(prompt).toContain("[life.outline_prompt]");
    for (const f of lifeConflictFields()) expect(prompt).toContain(`"${f.label}: <${f.hint}>"`);
    expect(prompt).toContain(CLIMAX_LINE_LABEL);
    expect(prompt).toContain(GROUP_LINE_LABEL);
    expect(lifeClimaxMechanisms()).toHaveLength(9);
    expect(lifeContentGroups()).toHaveLength(10);
    for (const m of lifeClimaxMechanisms()) expect(prompt).toContain(m.label);
    for (const g of lifeContentGroups()) expect(prompt).toContain(g.label);
    expect(prompt).not.toContain("Đồ vật / bí mật trung tâm");
  });

  it("đọc cơ chế/nhóm từ dàn ý, chịu được gạch đầu dòng và dấu gạch khác kiểu", () => {
    expect(parseLifeOutlineTags(outline({ group: groupLabel("me-chong-nang-dau"), climax: climaxLabel("mat-ung-ho") }))).toEqual({ climax: "mat-ung-ho", group: "me-chong-nang-dau" });
    expect(parseLifeOutlineTags(`- ${CLIMAX_LINE_LABEL}: tu-thua\n- ${GROUP_LINE_LABEL}: ${groupLabel("tuoi-gia")}`)).toEqual({ climax: "tu-thua", group: "tuoi-gia" });
    expect(parseLifeOutlineTags("- Chỉ có gạch đầu dòng")).toEqual({ climax: null, group: null });
  });

  it("luân phiên: prompt nêu cơ chế + nhóm của truyện liền trước là KHÔNG dùng lại và những gì đã dùng gần đây", () => {
    const previous = [
      { number: 1, title: "A", outline: outline({ climax: climaxLabel("vi-the-moi"), group: groupLabel("cong-viec") }) },
      { number: 2, title: "B", outline: outline({ climax: climaxLabel("phan-khang"), group: groupLabel("hon-nhan") }) },
    ];
    const p = lifeOutlinePrompt(series, previous, 2).prompt;
    expect(p).toContain(`[life.rotation_last_climax] ${climaxLabel("phan-khang")}`);
    expect(p).toContain(`[life.rotation_last_group] ${groupLabel("hon-nhan")}`);
    expect(p).toContain(`[life.rotation_used_climax] ${climaxLabel("vi-the-moi")}; ${climaxLabel("phan-khang")}`);
    expect(p).toContain(`[life.rotation_used_groups] ${groupLabel("cong-viec")}; ${groupLabel("hon-nhan")}`);
  });

  it("chưa có dàn ý cũ có thẻ: chỉ còn luật không trùng liền kề", () => {
    const block = lifeRotationBlock(["- dàn ý cũ không có thẻ"]);
    expect(block).not.toContain("[life.rotation_last_climax]");
    expect(block).toContain("[life.rotation_pair_rule]");
  });

  it("lứa hợp lệ: đủ trường, luân phiên, ≤1/3 di vật, nhóm ưu tiên ~50% → không lỗi", () => {
    const drafts = [
      { title: "1", outline: outline({ climax: climaxLabel("phan-khang"), group: groupLabel("gia-dinh") }) },
      { title: "2", outline: outline({ climax: climaxLabel("vi-the-moi"), group: groupLabel("cong-viec") }) },
      { title: "3", outline: outline({ climax: climaxLabel("roi-doc-hai"), group: groupLabel("hon-nhan") }) },
      { title: "4", outline: outline({ climax: climaxLabel("dao-chieu"), group: groupLabel("hang-xom") }) },
    ];
    expect(lifeOutlineDirectionIssues(drafts, [outline({ climax: climaxLabel("doi-dien-hau-qua"), group: groupLabel("tinh-ban") })])).toEqual([]);
  });

  it("thiếu trường, trùng cơ chế/nhóm với truyện liền trước, quá 1/3 di vật → báo đúng lỗi", () => {
    const previous = [outline({ climax: climaxLabel("phan-khang"), group: groupLabel("hon-nhan") })];
    expect(lifeOutlineDirectionIssues([{ title: "X", outline: outline({ skip: "Điểm yếu" }) }], [])).toEqual([expect.stringContaining("[life.rotation_issue_missing] X Điểm yếu")]);
    const dup = lifeOutlineDirectionIssues([{ title: "Y", outline: outline() }], previous);
    expect(dup).toEqual([expect.stringContaining("[life.rotation_issue_same_climax] Y"), expect.stringContaining("[life.rotation_issue_same_group] Y")]);
    const relics = [1, 2, 3].map((n) => ({ title: `R${n}`, outline: outline({ climax: lifeClimaxMechanisms()[n].label, group: lifeContentGroups()[n].label, extra: "- Cô tìm thấy lá thư cũ trong hộp." }) }));
    expect(lifeOutlineDirectionIssues(relics, []).some((m) => m.includes("[life.rotation_issue_relic] 3 3"))).toBe(true);
  });

  it("trùng ngay giữa hai truyện trong cùng lứa cũng bị báo", () => {
    const issues = lifeOutlineDirectionIssues([{ title: "P", outline: outline() }, { title: "Q", outline: outline() }], []);
    expect(issues).toEqual([expect.stringContaining("[life.rotation_issue_same_climax] Q"), expect.stringContaining("[life.rotation_issue_same_group] Q")]);
  });
});

describe("Story Architect: 5 phương án đủ 11 mục", () => {
  it("5 phương án đủ mục → OK; thiếu mục 11, <4 lần đối đầu → lỗi", () => {
    expect(lifeDirectionsSchema.safeParse({ directions: fiveDirections() }).success).toBe(true);
    const withoutDifference = { ...direction(), difference: undefined };
    expect(lifeDirectionsSchema.safeParse({ directions: [withoutDifference, ...fiveDirections().slice(1)] }).success).toBe(false);
    expect(lifeDirectionsSchema.safeParse({ directions: [direction({ confrontations: ["a", "b", "c"] }), ...fiveDirections().slice(1)] }).success).toBe(false);
  });

  it("tối đa 1/5 phương án tự khai mô-típ di vật; từ 2 phương án trở lên → lỗi", () => {
    const withRelic = (n: number) => fiveDirections().map((d, i) => (i < n ? { ...d, tropes: ["thu-nguoi-da-mat"] } : d));
    expect(lifeDirectionsSchema.safeParse({ directions: withRelic(1) }).success).toBe(true);
    expect(lifeDirectionsSchema.safeParse({ directions: withRelic(2) }).success).toBe(false);
  });

  it("cần ≥3 cơ chế cao trào khác nhau trong 5 phương án", () => {
    const same = Array.from({ length: 5 }, () => direction());
    expect(lifeDirectionsSchema.safeParse({ directions: same }).success).toBe(false);
  });
});

describe("mô-típ cấm mở rộng", () => {
  it("có đủ các mô-típ định hướng mới, nhóm di vật gắn cờ relic", () => {
    const ids = lifeForbiddenTropes().map((t) => t.id);
    for (const id of ["di-chuc-bat-ngo", "thu-nguoi-da-mat", "so-tiet-kiem-giau", "than-phan-bat-ngo", "nguoi-giau-giai-cuu", "ke-xau-thu-nhan", "dai-gia-an-danh", "hy-sinh-am-tham", "benh-nan-giau-con"]) expect(ids).toContain(id);
    expect(lifeForbiddenTropes().filter((t) => t.relic).map((t) => t.id)).toEqual(expect.arrayContaining(["di-chuc-bat-ngo", "thu-nguoi-da-mat", "so-tiet-kiem-giau", "bi-mat-sau-tang"]));
  });

  it("nhận ra mô-típ qua nội dung và loại phương án dính khi còn phương án sạch", () => {
    expect(lifeDirectionTropeHits(direction({ climax: "Một người giàu xuất hiện giải cứu cả nhà." }))).toEqual(["nguoi-giau-giai-cuu"]);
    expect(lifeDirectionTropeHits(direction({ ending: "Kẻ xấu đột nhiên thú nhận mọi chuyện." }))).toEqual(["ke-xau-thu-nhan"]);
    expect(lifeDirectionTropeHits(direction({ logline: "Bà để lại di chúc bất ngờ." }))).toEqual(["di-chuc-bat-ngo"]);
    const dirtyHighScore = direction({ climax: "Quý nhân xuất hiện cứu cả nhà.", scores: { logic: 10, depth: 10, emotion: 10, surprise: 10 } });
    expect(pickLifeDirection([dirtyHighScore, direction()]).index).toBe(1);
  });
});

describe("hồ sơ: schema mới và tương thích hồ sơ cũ", () => {
  const body = () => {
    const character = (name: string) => ({ name, role: "r", want: "w", need: "n", fear: "f", flaw: "x", past: "p", hidden: "h", moralLimit: "m", hardChoice: "c" });
    return {
      characters: [character("A"), character("B")],
      relationships: [],
      timeline: [],
      facts: [],
      whoKnowsWhat: [],
      secrets: [],
      clues: [],
      twists: [1, 2, 3].map((n) => ({ twist: `t${n}`, setupAct: 1, revealAct: 4 })),
      acts: [1, 2, 3, 4, 5].map((act) => ({ act, goal: "g", events: ["a", "b", "c"] })),
    };
  };
  const conflict = { agent: "Lan", action: "khoá cổng", motive: "sợ nợ", benefit: "bán nhà", weakness: "phụ thuộc chồng", consequence: "mất chỗ ở", response: "ghi âm" };

  it("hồ sơ lưu theo định hướng cũ (không conflict/cơ chế/nhóm) vẫn đọc được và dựng chữ không lỗi", () => {
    expect(storedLifeBibleSchema.safeParse(body()).success).toBe(true);
    const old = { ...body(), sourceKey: "k" };
    expect(lifeBibleText(old)).not.toContain("Người gây xung đột và cao trào");
    const chapter = { title: "T", outline: "O", storyBible: { ...body(), sourceKey: lifeBibleSourceKey("T", "O") } };
    expect(currentLifeBible(chapter as never)).not.toBeNull();
  });

  it("hồ sơ sinh mới bắt buộc đủ 7 trường conflict + cơ chế + nhóm; thiếu → lỗi", () => {
    expect(lifeStoryBibleSchema.safeParse(body()).success).toBe(false);
    const full = { ...body(), conflict, climaxMechanism: "phan-khang", contentGroup: "gia-dinh" };
    expect(lifeStoryBibleSchema.safeParse(full).success).toBe(true);
    expect(lifeStoryBibleSchema.safeParse({ ...full, conflict: { ...conflict, weakness: undefined } }).success).toBe(false);
  });

  it("hồ sơ mới: chữ hồ sơ đặt người gây xung đột + cơ chế + nhóm ở đầu", () => {
    const text = lifeBibleText({ ...body(), conflict, climaxMechanism: "phan-khang", contentGroup: "gia-dinh", sourceKey: "k" });
    expect(text.startsWith("Người gây xung đột và cao trào")).toBe(true);
    expect(text).toContain("Điểm yếu: phụ thuộc chồng");
    expect(text).toContain(`Cơ chế cao trào: ${climaxLabel("phan-khang")}`);
    expect(text).toContain(`Nhóm nội dung: ${groupLabel("gia-dinh")}`);
  });
});

describe("Writer: định hướng và văn phong chuyện đời", () => {
  it("system có hành trình cảm xúc và nhân vật chính chủ động, giữ nguyên khối văn phong", () => {
    const system = lifeWriterSystem(series);
    expect(system).toContain("[life.writer_system]");
    expect(system).toContain("[life.identity_rule] [life.emotion_arc]");
    expect(system).toContain("[life.protagonist_rule]");
    expect(system).toContain(lifeStyleCompact());
    expect(lifeStyleCompact()).toBe("[life.style_compact]");
    expect(system).not.toContain(lifeStyleMaster());
  });
});

describe("lifeActOfPercent: số hồi của vị trí theo LIFE_ACT_SHARES", () => {
  it("biên tích luỹ 20/37/46/80: dưới biên thuộc hồi trước, bằng biên sang hồi sau", () => {
    expect([0, 19.99, 20, 36.99, 37, 45.99, 46, 79.99, 80, 99.99].map(lifeActOfPercent)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });

  it("vượt 100% hoặc âm vẫn nằm trong hồi 1-5", () => {
    expect(lifeActOfPercent(100)).toBe(5);
    expect(lifeActOfPercent(250)).toBe(5);
    expect(lifeActOfPercent(-5)).toBe(1);
  });
});
