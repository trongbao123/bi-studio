import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import type { Ai } from "./editor";
import { LIFE_DOCTOR_MAX_ACT_REVISIONS_PER_ROUND, LIFE_DOCTOR_SEGMENT_MAX_WORDS } from "./constants/life-doctor-act-revision.constant";
import { reviseLifeScriptByAct, splitLifeRevisionSegments } from "./life-doctor-act-revision";

beforeEach(() => installPromptPack(buildFixturePack()));
afterEach(() => installPromptPack(buildFixturePack()));

/** Đoạn thử 50 từ, đầu đoạn là mã `Pn` để dò trong prompt. */
const para = (index: number, words = 50) => `P${index} ${"chữ ".repeat(words - 1)}`.trim();
const paras = (count: number, words = 50) => Array.from({ length: count }, (_x, i) => para(i, words));
const joined = (list: string[]) => list.join("\n\n");

type JsonRequest = { prompt: string; system: string; maxOutputTokens?: number };

function fakeAi(reply: (req: JsonRequest, call: number) => unknown): { ai: Ai; calls: JsonRequest[] } {
  const calls: JsonRequest[] = [];
  const ai = {
    lastModel: "fake",
    generateText: async () => "",
    generateJson: async (req: JsonRequest) => {
      calls.push(req);
      return reply(req, calls.length);
    },
  } as unknown as Ai;
  return { ai, calls };
}

const critical = (location: string) => ({ severity: "critical" as const, location, problem: "lỗi", fix: "sửa" });
const input = (text: string, notes: object) => ({ text, notes, rules: ["luật"], round: 1 });

describe("AC-B1 chia hồi", () => {
  it("20 đoạn đều nhau chia 2/5/5/5/3 theo tỷ lệ 10/25/25/25/15", () => {
    const segments = splitLifeRevisionSegments(paras(20));
    expect(segments.map((s) => [s.act, s.startPara, s.endPara])).toEqual([[1, 0, 1], [2, 2, 6], [3, 7, 11], [4, 12, 16], [5, 17, 19]]);
  });

  it("hồi dài hơn trần số từ được cắt thành các phần ≤ trần ở ranh giới đoạn", () => {
    const segments = splitLifeRevisionSegments(paras(100, 400));
    for (const segment of segments) expect(segment.words).toBeLessThanOrEqual(LIFE_DOCTOR_SEGMENT_MAX_WORDS);
    expect(segments.filter((s) => s.act === 3).length).toBeGreaterThan(1);
    expect(segments.at(0)?.startPara).toBe(0);
    expect(segments.at(-1)?.endPara).toBe(99);
    segments.slice(1).forEach((s, i) => expect(s.startPara).toBe(segments[i].endPara + 1));
  });
});

describe("AC-B2 sửa theo hồi", () => {
  it("finding trỏ đoạn 9 → chỉ 1 lượt, chỉ gửi hồi 3 + tóm tắt hồi khác, ghép đúng đoạn", async () => {
    const original = paras(20);
    const { ai, calls } = fakeAi(() => ({ paragraphs: [{ para: 9, text: "ĐÃ SỬA 9" }] }));
    const out = await reviseLifeScriptByAct(ai, input(joined(original), { findings: [critical("đoạn 9")] }));
    expect(calls).toHaveLength(1);
    expect(calls[0].prompt).toContain("P9 ");
    expect(calls[0].prompt).toContain("P7 ");
    expect(calls[0].prompt).not.toContain("P3 chữ chữ chữ chữ chữ chữ chữ chữ chữ chữ chữ chữ");
    expect(calls[0].prompt).toContain("Hồi 1");
    expect(calls[0].maxOutputTokens).toBeLessThanOrEqual(12_000);
    const result = out.split("\n\n");
    expect(result[9]).toBe("ĐÃ SỬA 9");
    expect(result.filter((_p, i) => i !== 9)).toEqual(original.filter((_p, i) => i !== 9));
  });

  it("đoạn model bịa ngoài hồi bị bỏ", async () => {
    const original = paras(20);
    const { ai } = fakeAi(() => ({ paragraphs: [{ para: 9, text: "OK" }, { para: 1, text: "BỊA" }] }));
    const out = await reviseLifeScriptByAct(ai, input(joined(original), { findings: [critical("đoạn 9")] }));
    expect(out.split("\n\n")[1]).toBe(original[1]);
  });

  it("finding kết truyện đi vào hồi cuối", async () => {
    const { ai, calls } = fakeAi(() => ({ paragraphs: [] }));
    await reviseLifeScriptByAct(ai, input(joined(paras(20)), { findings: [critical("Kết truyện")] }));
    expect(calls).toHaveLength(1);
    expect(calls[0].prompt).toContain("P19 ");
    expect(calls[0].prompt).toContain("P17 ");
  });

  it("finding 'hồi 2' và góp ý đoạn đi đúng hồi; finding minor không tạo việc", async () => {
    const { ai, calls } = fakeAi(() => ({ paragraphs: [] }));
    const notes = { findings: [critical("hồi 2"), { severity: "minor", location: "hồi 4", problem: "x", fix: "y" }], issues: [{ para: 12, kind: "k", note: "n" }] };
    await reviseLifeScriptByAct(ai, input(joined(paras(20)), notes));
    expect(calls).toHaveLength(2);
    expect(calls[0].prompt).toContain("P2 ");
    expect(calls[1].prompt).toContain("P12 ");
  });

  it("giới hạn số hồi mỗi vòng, hồi nặng nhất trước", async () => {
    const { ai, calls } = fakeAi(() => ({ paragraphs: [] }));
    const notes = { findings: [
      { severity: "major" as const, location: "hồi 1", problem: "a", fix: "b" },
      { severity: "major" as const, location: "hồi 2", problem: "a", fix: "b" },
      critical("hồi 3"), critical("hồi 3"),
      { severity: "major" as const, location: "hồi 4", problem: "a", fix: "b" },
      critical("hồi 5"),
    ] };
    await reviseLifeScriptByAct(ai, input(joined(paras(20)), notes));
    expect(calls).toHaveLength(LIFE_DOCTOR_MAX_ACT_REVISIONS_PER_ROUND);
    const sent = calls.map((c) => c.prompt).join("\n");
    for (const index of [8, 18, 0]) expect(sent).toContain(`[${index}] P${index} `);
    for (const index of [3, 13]) expect(sent).not.toContain(`[${index}] `);
  });

  it("không có việc nào → không gọi AI, trả nguyên văn", async () => {
    const { ai, calls } = fakeAi(() => ({ paragraphs: [] }));
    const text = joined(paras(20));
    expect(await reviseLifeScriptByAct(ai, input(text, { findings: [] }))).toBe(text);
    expect(calls).toHaveLength(0);
  });

  it("việc không có vị trí rơi vào hồi yếu nhất của Doctor", async () => {
    const { ai, calls } = fakeAi(() => ({ paragraphs: [] }));
    await reviseLifeScriptByAct(ai, input(joined(paras(20)), { bibleConflicts: ["lệch tuổi"], weakestAct: { act: 4, startPara: 12, endPara: 16 } }));
    expect(calls).toHaveLength(1);
    expect(calls[0].prompt).toContain("P14 ");
  });

  it("báo hồi đang sửa qua onSegment", async () => {
    const { ai } = fakeAi(() => ({ paragraphs: [] }));
    const seen: number[] = [];
    await reviseLifeScriptByAct(ai, { ...input(joined(paras(20)), { findings: [critical("đoạn 9")] }), onSegment: (segment) => void seen.push(segment.act) });
    expect(seen).toEqual([3]);
  });
});

describe("AC-B3 lỗi từng hồi", () => {
  it("một hồi lỗi, hồi khác vẫn ghép", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { ai } = fakeAi((_req, call) => {
      if (call === 1) throw new Error("JSON hỏng");
      return { paragraphs: [{ para: 12, text: "XONG 12" }] };
    });
    const notes = { findings: [critical("hồi 3"), critical("hồi 3"), critical("đoạn 12")] };
    const out = await reviseLifeScriptByAct(ai, input(joined(paras(20)), notes));
    expect(out.split("\n\n")[12]).toBe("XONG 12");
  });

  it("mọi hồi lỗi thì ném lỗi để nơi gọi lùi về viết lại hồi", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { ai } = fakeAi(() => { throw new Error("JSON hỏng"); });
    await expect(reviseLifeScriptByAct(ai, input(joined(paras(20)), { findings: [critical("đoạn 9")] }))).rejects.toThrow("JSON hỏng");
  });

  it("hết quota ném ngay, không thử hồi kế", async () => {
    const { ai, calls } = fakeAi(() => { throw new QuotaExhaustedError("hết"); });
    await expect(reviseLifeScriptByAct(ai, input(joined(paras(20)), { findings: [critical("hồi 2"), critical("hồi 3")] }))).rejects.toBeInstanceOf(QuotaExhaustedError);
    expect(calls).toHaveLength(1);
  });
});
