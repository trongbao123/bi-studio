import { describe, expect, it } from "vitest";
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
  LIFE_STYLE_COMPACT,
  LIFE_STYLE_MASTER,
  LIFE_ACT_SHARES,
  LIFE_ACTS,
  LIFE_CLIMAX_MECHANISMS,
  LIFE_CONFLICT_FIELDS,
  LIFE_CONTENT_GROUPS,
  LIFE_FORBIDDEN_TROPES,
  lifeActWords,
} from "./life-direction";
import { LIFE_AB_WORDS, lifeChapterPrompt, lifeContinueTask, lifeIsFinalPart, lifeOutlinePrompt, lifeWriterSystem, LIFE_PART_WORDS } from "./life";
import { CLIMAX_LINE_LABEL, GROUP_LINE_LABEL, lifeOutlineDirectionIssues, lifeRotationBlock, parseLifeOutlineTags } from "./life-rotation";

const series = { title: "Kênh", bible: "bible", style: "", targetWords: 11000, genre: "Chuyện đời" } as unknown as Series;

function outline(over: { climax?: string; group?: string; extra?: string; skip?: string } = {}): string {
  const lines = LIFE_CONFLICT_FIELDS.map((f) => `${f.label}: nội dung ${f.id}`).filter((line) => !over.skip || !line.startsWith(over.skip));
  return [
    "Người kể: tôi — người con dâu",
    ...lines,
    `${CLIMAX_LINE_LABEL}: ${over.climax ?? "phản kháng trực diện"}`,
    `${GROUP_LINE_LABEL}: ${over.group ?? "Hôn nhân"}`,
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

const MECHANISMS = LIFE_CLIMAX_MECHANISMS.slice(0, 5).map((m) => m.id);
const fiveDirections = () => MECHANISMS.map((climaxMechanism) => direction({ climaxMechanism }));

describe("5 hồi theo định hướng: tỷ lệ 10/25/25/25/15", () => {
  it("LIFE_ACTS có 5 hồi, tỷ lệ cộng 100, mỗi hồi ghi tỷ lệ", () => {
    expect(LIFE_ACTS).toHaveLength(5);
    expect(LIFE_ACT_SHARES).toEqual([10, 25, 25, 25, 15]);
    LIFE_ACTS.forEach((act, i) => {
      expect(act).toContain(`HỒI ${i + 1}`);
      expect(act).toContain(`(${LIFE_ACT_SHARES[i]}%`);
    });
    expect(LIFE_ACTS[3]).toContain("CHỦ ĐỘNG");
  });

  it("số từ mỗi hồi của truyện 11.000 từ: 1.100/2.750/2.750/2.750/1.650", () => {
    expect(lifeActWords(LIFE_AB_WORDS[60])).toEqual([1100, 2750, 2750, 2750, 1650]);
  });

  it("prompt viết truyện ghi số từ từng hồi theo targetWords", () => {
    const chapter = { id: 1, number: 3, title: "T", outline: "O", storyBible: null } as unknown as Chapter;
    expect(lifeChapterPrompt(series, chapter).prompt).toContain("HỒI 2 — Xung đột leo thang (25%, ≈2750 từ)");
  });

  it("chia lượt viết 11.000 từ: 4 lượt, tổng ≈ 11.000, ranh lượt lệch ranh hồi không quá 1.100 từ", () => {
    const target = LIFE_AB_WORDS[60];
    const turnEnds: number[] = [];
    let written = 0;
    while (!lifeIsFinalPart(written, target)) {
      written += LIFE_PART_WORDS;
      turnEnds.push(written);
    }
    written += Math.max(target - written, LIFE_PART_WORDS);
    turnEnds.push(written);
    expect(turnEnds).toHaveLength(4);
    expect(Math.abs(written - target)).toBeLessThanOrEqual(LIFE_PART_WORDS / 10);
    const actEnds = lifeActWords(target).reduce<number[]>((acc, w) => [...acc, (acc.at(-1) ?? 0) + w], []);
    for (const end of turnEnds) expect(Math.min(...actEnds.map((a) => Math.abs(a - end)))).toBeLessThanOrEqual(1100);
    expect(lifeContinueTask(8250, target)).toContain("kết trọn vẹn");
  });
});

describe("dàn ý: 7 trường người gây xung đột + cơ chế cao trào + nhóm nội dung", () => {
  const prompt = lifeOutlinePrompt(series, [], 3).prompt;

  it("prompt đòi đủ 7 trường, cơ chế, nhóm; có 9 cơ chế, 10 nhóm; không còn trường đồ vật trung tâm", () => {
    for (const f of LIFE_CONFLICT_FIELDS) expect(prompt).toContain(`"${f.label}:`);
    expect(prompt).toContain(`"${CLIMAX_LINE_LABEL}:`);
    expect(prompt).toContain(`"${GROUP_LINE_LABEL}:`);
    for (const m of LIFE_CLIMAX_MECHANISMS) expect(prompt).toContain(m.label);
    for (const g of LIFE_CONTENT_GROUPS) expect(prompt).toContain(g.label);
    expect(prompt).not.toContain("Đồ vật / bí mật trung tâm");
    expect(prompt).toContain("TÒ MÒ → BẤT BÌNH → TỨC GIẬN → HỒI HỘP → MONG CHỜ → GIẢI TỎA → DƯ ÂM");
    expect(prompt).toContain("khoảng 50%");
  });

  it("đọc cơ chế/nhóm từ dàn ý, chịu được gạch đầu dòng và dấu gạch khác kiểu", () => {
    expect(parseLifeOutlineTags(outline({ group: "Mẹ chồng - nàng dâu", climax: "Người gây xung đột mất sự ủng hộ" }))).toEqual({ climax: "mat-ung-ho", group: "me-chong-nang-dau" });
    expect(parseLifeOutlineTags(`- ${CLIMAX_LINE_LABEL}: tu-thua\n- ${GROUP_LINE_LABEL}: Tuổi già`)).toEqual({ climax: "tu-thua", group: "tuoi-gia" });
    expect(parseLifeOutlineTags("- Chỉ có gạch đầu dòng")).toEqual({ climax: null, group: null });
  });

  it("luân phiên: prompt nêu cơ chế + nhóm của truyện liền trước là KHÔNG dùng lại và những gì đã dùng gần đây", () => {
    const previous = [
      { number: 1, title: "A", outline: outline({ climax: "xây dựng được vị thế mới", group: "Công việc" }) },
      { number: 2, title: "B", outline: outline({ climax: "phản kháng trực diện", group: "Hôn nhân" }) },
    ];
    const p = lifeOutlinePrompt(series, previous, 2).prompt;
    expect(p).toContain('Truyện liền trước dùng cơ chế cao trào "phản kháng trực diện"');
    expect(p).toContain('Truyện liền trước thuộc nhóm "Hôn nhân"');
    expect(p).toContain("Cơ chế đã dùng gần đây: xây dựng được vị thế mới; phản kháng trực diện");
    expect(p).toContain("Nhóm đã dùng gần đây: Công việc; Hôn nhân");
  });

  it("chưa có dàn ý cũ có thẻ: chỉ còn luật không trùng liền kề", () => {
    const block = lifeRotationBlock(["- dàn ý cũ không có thẻ"]);
    expect(block).not.toContain("Truyện liền trước dùng");
    expect(block).toContain("không để hai truyện liền nhau cùng cơ chế cao trào hoặc cùng nhóm nội dung");
  });

  it("lứa hợp lệ: đủ trường, luân phiên, ≤1/3 di vật, nhóm ưu tiên ~50% → không lỗi", () => {
    const drafts = [
      { title: "1", outline: outline({ climax: "phản kháng trực diện", group: "Gia đình" }) },
      { title: "2", outline: outline({ climax: "xây dựng được vị thế mới", group: "Công việc" }) },
      { title: "3", outline: outline({ climax: "rời một mối quan hệ độc hại", group: "Hôn nhân" }) },
      { title: "4", outline: outline({ climax: "một quyết định đảo chiều quyền lực", group: "Hàng xóm" }) },
    ];
    expect(lifeOutlineDirectionIssues(drafts, [outline({ climax: "đối phương thất bại vì chính lựa chọn của mình", group: "Tình bạn" })])).toEqual([]);
  });

  it("thiếu trường, trùng cơ chế/nhóm với truyện liền trước, quá 1/3 di vật → báo đúng lỗi", () => {
    const previous = [outline({ climax: "phản kháng trực diện", group: "Hôn nhân" })];
    expect(lifeOutlineDirectionIssues([{ title: "X", outline: outline({ skip: "Điểm yếu" }) }], [])).toEqual([expect.stringContaining("thiếu dòng: Điểm yếu")]);
    const dup = lifeOutlineDirectionIssues([{ title: "Y", outline: outline() }], previous);
    expect(dup).toEqual([expect.stringContaining("trùng cơ chế"), expect.stringContaining("trùng nhóm")]);
    const relics = [1, 2, 3].map((n) => ({ title: `R${n}`, outline: outline({ climax: LIFE_CLIMAX_MECHANISMS[n].label, group: LIFE_CONTENT_GROUPS[n].label, extra: "- Cô tìm thấy lá thư để lại trong hộp." }) }));
    expect(lifeOutlineDirectionIssues(relics, []).some((m) => m.includes("3/3 truyện dùng bí mật qua di vật"))).toBe(true);
  });

  it("trùng ngay giữa hai truyện trong cùng lứa cũng bị báo", () => {
    const issues = lifeOutlineDirectionIssues([{ title: "P", outline: outline() }, { title: "Q", outline: outline() }], []);
    expect(issues).toEqual([expect.stringContaining('"Q" trùng cơ chế'), expect.stringContaining('"Q" trùng nhóm')]);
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
    const ids = LIFE_FORBIDDEN_TROPES.map((t) => t.id);
    for (const id of ["di-chuc-bat-ngo", "thu-nguoi-da-mat", "so-tiet-kiem-giau", "than-phan-bat-ngo", "nguoi-giau-giai-cuu", "ke-xau-thu-nhan", "dai-gia-an-danh", "hy-sinh-am-tham", "benh-nan-giau-con"]) expect(ids).toContain(id);
    expect(LIFE_FORBIDDEN_TROPES.filter((t) => t.relic).map((t) => t.id)).toEqual(expect.arrayContaining(["di-chuc-bat-ngo", "thu-nguoi-da-mat", "so-tiet-kiem-giau", "bi-mat-sau-tang"]));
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
    expect(text).toContain("Cơ chế cao trào: phản kháng trực diện");
    expect(text).toContain("Nhóm nội dung: Gia đình");
  });
});

describe("Writer: định hướng và văn phong chuyện đời", () => {
  it("system có hành trình cảm xúc và nhân vật chính chủ động, giữ nguyên khối văn phong", () => {
    const system = lifeWriterSystem(series);
    expect(system).toContain("TỨC GIẬN");
    expect(system).toContain("KHÔNG chỉ chịu đựng");
    expect(system).toContain(`VĂN PHONG:\n${LIFE_STYLE_COMPACT}`);
    expect(system).not.toContain(LIFE_STYLE_MASTER);
    expect(LIFE_STYLE_COMPACT.length).toBeLessThanOrEqual(1600);
    expect(LIFE_STYLE_COMPACT).toContain("(TRÁNH):\nBà Lan đứng chết lặng.");
    expect(LIFE_STYLE_COMPACT).toContain("(HƯỚNG TỚI):\n— Mẹ xuống bếp ăn trước đi.");
    expect(LIFE_STYLE_COMPACT).toContain("Đồ của mẹ, chắc chúng mày cũng không tiện dùng.");
    expect(system).toContain("Thoại chiếm khoảng 1/3");
    expect(system).not.toContain("NGHẸN");
  });
});
