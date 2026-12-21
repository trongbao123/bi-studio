import { describe, expect, it } from "vitest";
import { actLabels, actStates, actWordProgress, activeActNumber, groupBeatsIntoActs, outlineParts, paragraphActStarts, type OutlineBeat } from "./chapter-acts";
import { ChapterActState } from "./enums/ChapterActState.enum";
import { LIFE_ACT_SHARES, lifeActWords } from "./life-direction";
import { wordCount } from "./prompts";

const TARGET = 25_000;
const OUTLINE = [
  "Người kể: ngôi thứ ba, người dẫn kể về bà Sen, 73 tuổi",
  "Hành động gây xung đột: chia việc; khi đến lượt: gửi bà lên xe",
  "Lời hứa: Bà Sen ngồi ở bến xe từ sáng tới tối.",
  "Chữ thumbnail: MẸ Ở BẾN XE",
  "",
  "- Mở kiểu tóm việc sốc: bà ngồi ở bến xe",
  "- Bà tự quyết đêm ấy",
  "- Kết: Định đến xin mẹ về",
  "Cảm xúc chính: phẫn uất",
].join("\n");

const beat = (text: string, act: number | null = null): OutlineBeat => ({ text, act });
const beats = (count: number) => Array.from({ length: count }, (_x, index) => beat(`nhịp ${index + 1}`));
const countsPerAct = (grouped: ReturnType<typeof groupBeatsIntoActs>) => grouped.map((entry) => entry.beats.length);
const flatten = (grouped: ReturnType<typeof groupBeatsIntoActs>) => grouped.flatMap((entry) => entry.beats);

describe("AC-9 outlineParts", () => {
  it("tách facts 'Nhãn: giá trị' và nhịp '- ...', Lời hứa đứng đầu", () => {
    const parts = outlineParts(OUTLINE);
    expect(parts.facts[0]).toEqual({ label: "Lời hứa", value: "Bà Sen ngồi ở bến xe từ sáng tới tối." });
    expect(parts.facts.map((fact) => fact.label)).toEqual(["Lời hứa", "Người kể", "Hành động gây xung đột", "Chữ thumbnail", "Cảm xúc chính"]);
    expect(parts.beats.map((entry) => entry.text)).toEqual(["Mở kiểu tóm việc sốc: bà ngồi ở bến xe", "Bà tự quyết đêm ấy", "Kết: Định đến xin mẹ về"]);
  });

  it("chỉ tách ở dấu hai chấm đầu tiên", () => {
    const parts = outlineParts("Hành động: a; b: c");
    expect(parts.facts).toEqual([{ label: "Hành động", value: "a; b: c" }]);
  });

  it("tiêu đề 'Hồi n' gán số hồi cho các nhịp sau nó; số ngoài 1-5 bị bỏ qua", () => {
    const parts = outlineParts(["HỒI 1 — Bất công", "- a", "- b", "Hồi 4: Ra tay", "- c", "Hồi 9", "- d"].join("\n"));
    expect(parts.beats).toEqual([beat("a", 1), beat("b", 1), beat("c", 4), beat("d", 4)]);
    expect(parts.facts).toEqual([]);
  });

  it("dàn ý rỗng hoặc chỉ dòng trống → không facts, không nhịp", () => {
    expect(outlineParts("")).toEqual({ facts: [], beats: [] });
    expect(outlineParts("\n\n  \n")).toEqual({ facts: [], beats: [] });
  });

  it("dòng không phải facts cũng không phải nhịp bị bỏ", () => {
    expect(outlineParts("một dòng không có dấu hai chấm")).toEqual({ facts: [], beats: [] });
  });
});

describe("AC-9 groupBeatsIntoActs: ba mức ưu tiên và biên B=0,1,5,7,30", () => {
  it("luôn trả đúng 5 hồi, B=0 → năm hồi rỗng", () => {
    const grouped = groupBeatsIntoActs([], null);
    expect(grouped.map((entry) => entry.act)).toEqual([1, 2, 3, 4, 5]);
    expect(countsPerAct(grouped)).toEqual([0, 0, 0, 0, 0]);
  });

  it("theo tỷ lệ tích luỹ LIFE_ACT_SHARES: B=1 → hồi 4; B=5 → 1,2,4,4,5; B=7 → 1,2,2,4,4,4,5", () => {
    expect(countsPerAct(groupBeatsIntoActs(beats(1), null))).toEqual([0, 0, 0, 1, 0]);
    expect(countsPerAct(groupBeatsIntoActs(beats(5), null))).toEqual([1, 1, 0, 2, 1]);
    expect(countsPerAct(groupBeatsIntoActs(beats(7), null))).toEqual([1, 2, 0, 3, 1]);
  });

  it("B=30: giữ thứ tự, đủ 30 nhịp, chia 6/5/3/10/6", () => {
    const input = beats(30);
    const grouped = groupBeatsIntoActs(input, null);
    expect(countsPerAct(grouped)).toEqual([6, 5, 3, 10, 6]);
    expect(flatten(grouped)).toEqual(input.map((entry) => entry.text));
    expect(LIFE_ACT_SHARES).toEqual([20, 17, 9, 34, 20]);
  });

  it("mức 1: hồ sơ truyện có acts → dùng events của hồ sơ, bỏ qua dàn ý", () => {
    const plan = [
      { act: 2, events: ["e2a", "e2b"] },
      { act: 1, events: ["e1"] },
      { act: 5, events: ["e5"] },
    ];
    const grouped = groupBeatsIntoActs([beat("x", 3), beat("y")], plan);
    expect(grouped.map((entry) => entry.beats)).toEqual([["e1"], ["e2a", "e2b"], [], [], ["e5"]]);
  });

  it("hồ sơ có acts rỗng hoặc toàn số hồi ngoài 1-5 → rơi xuống mức sau", () => {
    expect(countsPerAct(groupBeatsIntoActs(beats(1), []))).toEqual([0, 0, 0, 1, 0]);
    expect(countsPerAct(groupBeatsIntoActs(beats(1), [{ act: 7, events: ["z"] }]))).toEqual([0, 0, 0, 1, 0]);
  });

  it("mức 2: nhịp có tiêu đề Hồi trong dàn ý → gom theo tiêu đề; nhịp trước tiêu đề đầu vào hồi 1", () => {
    const grouped = groupBeatsIntoActs([beat("a"), beat("b", 3), beat("c", 3), beat("d", 5)], null);
    expect(grouped.map((entry) => entry.beats)).toEqual([["a"], [], ["b", "c"], [], ["d"]]);
  });
});

describe("AC-10 actWordProgress: tổng các hồi = tổng số từ", () => {
  const paragraph = (index: number, words = 50) => `P${index} ${"chữ ".repeat(words - 1)}`.trim();
  const paragraphs = (count: number) => Array.from({ length: count }, (_x, index) => paragraph(index));
  const written = (list: ReturnType<typeof actWordProgress>) => list.map((entry) => entry.written);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

  it("chương xong: cộng từ theo hồi qua splitLifeRevisionSegments, mục tiêu theo lifeActWords", () => {
    const list = actWordProgress({ paragraphs: paragraphs(20), writtenWords: 0, targetWords: TARGET, finished: true });
    expect(written(list)).toEqual([200, 150, 100, 350, 200]);
    expect(list.map((entry) => entry.target)).toEqual(lifeActWords(TARGET));
    expect(list.map((entry) => entry.act)).toEqual([1, 2, 3, 4, 5]);
    expect(sum(written(list))).toBe(wordCount(paragraphs(20).join("\n\n")));
  });

  it("chương xong nhưng ít đoạn: hồi không có đoạn = 0, tổng vẫn khớp", () => {
    const list = actWordProgress({ paragraphs: paragraphs(1), writtenWords: 0, targetWords: TARGET, finished: true });
    expect(sum(written(list))).toBe(50);
    expect(written(list).filter((value) => value === 0)).toHaveLength(4);
  });

  it("chương xong không có đoạn nào → toàn 0", () => {
    expect(written(actWordProgress({ paragraphs: [], writtenWords: 0, targetWords: TARGET, finished: true }))).toEqual([0, 0, 0, 0, 0]);
  });

  it("đang viết: lấp dần từ hồi 1; 0 → toàn 0; một phần; đúng mục tiêu", () => {
    const base = { paragraphs: [], targetWords: TARGET, finished: false };
    expect(written(actWordProgress({ ...base, writtenWords: 0 }))).toEqual([0, 0, 0, 0, 0]);
    expect(written(actWordProgress({ ...base, writtenWords: 6000 }))).toEqual([5000, 1000, 0, 0, 0]);
    expect(written(actWordProgress({ ...base, writtenWords: TARGET }))).toEqual(lifeActWords(TARGET));
  });

  it("đang viết vượt mục tiêu: phần dư dồn hồi cuối, tổng giữ nguyên", () => {
    const list = actWordProgress({ paragraphs: [], writtenWords: 26_000, targetWords: TARGET, finished: false });
    expect(written(list)).toEqual([5000, 4250, 2250, 8500, 6000]);
    expect(sum(written(list))).toBe(26_000);
  });

  it("mục tiêu = 0: toàn bộ dồn hồi cuối, không chia cho 0", () => {
    const list = actWordProgress({ paragraphs: [], writtenWords: 120, targetWords: 0, finished: false });
    expect(written(list)).toEqual([0, 0, 0, 0, 120]);
    expect(list.every((entry) => entry.target === 0)).toBe(true);
  });
});

describe("AC-4/AC-8 actStates", () => {
  const progress = (values: number[]) => values.map((value, index) => ({ act: index + 1, written: value, target: lifeActWords(TARGET)[index] }));
  const full = lifeActWords(TARGET);
  const states = (list: ChapterActState[]) => list;

  it("chưa viết gì → cả 5 hồi Pending", () => {
    expect(states(actStates({ progress: progress([0, 0, 0, 0, 0]), writing: false, weakestAct: null }))).toEqual(Array(5).fill(ChapterActState.Pending));
  });

  it("đang viết: hồi đã đủ = Done, hồi đang lấp = Writing, sau đó Pending", () => {
    expect(actStates({ progress: progress([5000, 1000, 0, 0, 0]), writing: true, weakestAct: null }))
      .toEqual([ChapterActState.Done, ChapterActState.Writing, ChapterActState.Pending, ChapterActState.Pending, ChapterActState.Pending]);
  });

  it("đang viết mà chưa có chữ → hồi 1 là Writing", () => {
    expect(actStates({ progress: progress([0, 0, 0, 0, 0]), writing: true, weakestAct: null })[0]).toBe(ChapterActState.Writing);
  });

  it("đang viết, mọi hồi đã đủ chỉ tiêu → hồi cuối vẫn là Writing", () => {
    expect(actStates({ progress: progress(full), writing: true, weakestAct: null }).at(-1)).toBe(ChapterActState.Writing);
  });

  it("chương xong: hồi có chữ = Done, hồi trống = Pending, hồi yếu nhất = Weak", () => {
    expect(actStates({ progress: progress([100, 100, 100, 100, 0]), writing: false, weakestAct: 3 }))
      .toEqual([ChapterActState.Done, ChapterActState.Done, ChapterActState.Weak, ChapterActState.Done, ChapterActState.Pending]);
  });

  it("weakestAct ngoài 1-5, không nguyên hoặc null → không tô", () => {
    for (const weakest of [null, 0, 6, 2.5, Number.NaN]) {
      expect(actStates({ progress: progress([1, 1, 1, 1, 1]), writing: false, weakestAct: weakest })).toEqual(Array(5).fill(ChapterActState.Done));
    }
  });

  it("hồi yếu nhưng chưa có chữ → vẫn Pending (không tô vàng hồi trống)", () => {
    expect(actStates({ progress: progress([1, 1, 1, 1, 0]), writing: false, weakestAct: 5 }).at(-1)).toBe(ChapterActState.Pending);
  });
});

describe("AC-6 paragraphActStarts", () => {
  it("trả chỉ số đoạn đầu mỗi hồi (20 đoạn đều nhau → 0,4,7,9,16)", () => {
    const paragraphs = Array.from({ length: 20 }, (_x, index) => `P${index} ${"chữ ".repeat(49)}`.trim());
    expect(paragraphActStarts(paragraphs)).toEqual([
      { paragraphIndex: 0, act: 1 }, { paragraphIndex: 4, act: 2 }, { paragraphIndex: 7, act: 3 }, { paragraphIndex: 9, act: 4 }, { paragraphIndex: 16, act: 5 },
    ]);
  });

  it("hồi dài bị cắt khúc chỉ đánh dấu một lần; không đoạn → rỗng", () => {
    const longParagraphs = Array.from({ length: 100 }, (_x, index) => `P${index} ${"chữ ".repeat(399)}`.trim());
    const starts = paragraphActStarts(longParagraphs);
    expect(starts.map((start) => start.act)).toEqual([1, 2, 3, 4, 5]);
    expect(paragraphActStarts([])).toEqual([]);
  });
});

describe("AC-6/AC-8 activeActNumber: hồi AI đang lấp", () => {
  const progress = (values: number[]) => values.map((value, index) => ({ act: index + 1, written: value, target: lifeActWords(TARGET)[index] }));

  it("hồi đầu tiên chưa đủ chỉ tiêu; đủ cả năm thì hồi 5; chưa viết thì hồi 1", () => {
    expect(activeActNumber(progress([5000, 1000, 0, 0, 0]))).toBe(2);
    expect(activeActNumber(progress(lifeActWords(TARGET)))).toBe(5);
    expect(activeActNumber(progress([0, 0, 0, 0, 0]))).toBe(1);
  });
});

describe("AC-6 actLabels: nhãn ngắn của hồi", () => {
  const fallback = ["Bất công", "Phản bội", "Chạm đáy", "Ra tay", "Nhân quả"];

  it("ưu tiên mục tiêu hồi trong hồ sơ truyện, cắt gọn ở ranh giới từ; hồi thiếu dùng tên mặc định", () => {
    const labels = actLabels([{ act: 2, goal: "Bà tự quyết đêm đầu tiên và đối đầu Trâm lần một ở phòng trọ cạnh chợ" }], fallback);
    expect(labels[1].endsWith("…")).toBe(true);
    expect(labels[1].length).toBeLessThanOrEqual(41);
    expect(labels[1].startsWith("Bà tự quyết đêm đầu tiên")).toBe(true);
    expect(labels[0]).toBe("Bất công");
    expect(labels[4]).toBe("Nhân quả");
  });

  it("mục tiêu ngắn giữ nguyên; không hồ sơ → toàn tên mặc định; thiếu tên mặc định → rỗng", () => {
    expect(actLabels([{ act: 1, goal: "Bến xe" }], fallback)[0]).toBe("Bến xe");
    expect(actLabels(null, fallback)).toEqual(fallback);
    expect(actLabels(null, [])).toEqual(["", "", "", "", ""]);
  });

  it("hồ sơ có số hồi ngoài 1-5 hoặc goal rỗng → bỏ qua", () => {
    expect(actLabels([{ act: 9, goal: "x" }, { act: 3, goal: "   " }], fallback)).toEqual(fallback);
  });
});
