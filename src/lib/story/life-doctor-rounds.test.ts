import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import type { Ai } from "./editor";
import { runLifeDoctorRounds } from "./life-doctor-rounds";
import { WriteProgressStep } from "./enums/WriteProgressStep.enum";

const { progress } = vi.hoisted(() => ({ progress: vi.fn(async () => undefined) }));
vi.mock("./write-progress", async (importOriginal) => ({ ...(await importOriginal<typeof import("./write-progress")>()), reportWriteProgress: progress }));
vi.mock("./life-reference", () => ({ getLifeReference: async () => ({ lesson: "" }) }));

beforeEach(() => {
  installPromptPack(buildFixturePack());
  progress.mockClear();
});
afterEach(() => installPromptPack(buildFixturePack()));

const para = (index: number) => `P${index} ${"chữ ".repeat(49)}`.trim();
const script = Array.from({ length: 20 }, (_x, i) => para(i)).join("\n\n");

const recorder = {
  start: async () => ({ done: async () => undefined, fail: async () => undefined, returned: async () => undefined }),
} as never;

describe("AC-B/D vòng Doctor sửa theo hồi + ghi tiến độ", () => {
  it("vòng 1 sửa riêng hồi 4, báo 'Doctor vòng 1 – sửa hồi 4', vòng 2 chấm bản đã sửa", async () => {
    const requests: { prompt: string }[] = [];
    const ai = {
      lastModel: "fake",
      generateText: async () => "",
      generateJson: async (req: { prompt: string }) => {
        requests.push(req);
        return { paragraphs: [{ para: 9, text: "ĐÃ SỬA 9" }] };
      },
    } as unknown as Ai;
    const verdicts = [
      { score: 60, issues: [], findings: [{ severity: "critical", location: "đoạn 9", problem: "p", fix: "f" }], bibleConflicts: [], weakestAct: null },
      { score: 90, issues: [], findings: [], bibleConflicts: [], weakestAct: null },
    ];
    const graded: string[] = [];
    const critique = vi.fn(async (_ai: Ai, o: { text: string }) => {
      graded.push(o.text);
      return verdicts[graded.length - 1] as never;
    });
    const out = await runLifeDoctorRounds({
      ai, recorder, ctx: { chapterId: 7 } as never, channel: "chuyen-doi" as never, rules: [], content: script,
      passScore: 80, blockScore: 80, rounds: 3, reviewer: { name: "Script Doctor", roundNoun: "lượt chấm" }, critique,
    });
    expect(requests).toHaveLength(1);
    expect(requests[0].prompt).not.toContain("P3 chữ");
    expect(graded[1].split("\n\n")[9]).toBe("ĐÃ SỬA 9");
    expect(out.gate).toBeNull();
    expect(out.text.split("\n\n")[9]).toBe("ĐÃ SỬA 9");
    const details = progress.mock.calls.map((call) => (call as unknown as [number, { detail?: string | null }])[1].detail).filter(Boolean);
    expect(details).toContain("Doctor vòng 1 – sửa hồi 4");
    expect(progress.mock.calls.some((call) => (call as unknown as [number, { step?: WriteProgressStep }])[1].step === WriteProgressStep.Doctor)).toBe(true);
  });
});

describe("REWRITE-KEEP-BEST AC-2 Doctor giữ bản điểm cao nhất", () => {
  it("điểm 64 → 69 → 69 → 62: trả bản vòng 2 (hoà thì bản sớm), lý do ghi lịch sử điểm và 'giữ bản vòng 2 (điểm 69)'", async () => {
    let revision = 0;
    const ai = {
      lastModel: "fake",
      generateText: async () => "",
      generateJson: async () => ({ paragraphs: [{ para: 9, text: `BẢN SỬA ${++revision}` }] }),
    } as unknown as Ai;
    const scores = [64, 69, 69, 62];
    const graded: string[] = [];
    const critique = vi.fn(async (_ai: Ai, o: { text: string }) => {
      graded.push(o.text);
      return { score: scores[graded.length - 1], issues: [], findings: [{ severity: "critical", location: "đoạn 9", problem: "p", fix: "f" }], bibleConflicts: [], weakestAct: null } as never;
    });
    const out = await runLifeDoctorRounds({
      ai, recorder, ctx: { chapterId: 7 } as never, channel: "chuyen-doi" as never, rules: [], content: script,
      passScore: 80, blockScore: 80, rounds: 4, reviewer: { name: "Script Doctor", roundNoun: "lượt chấm" }, critique,
    });
    expect(graded).toHaveLength(4);
    expect(out.text).toBe(graded[1]);
    expect(out.gate?.status).toBe("blocked");
    expect(out.gate?.reason).toContain("64 → 69 → 69 → 62");
    expect(out.gate?.reason).toContain("giữ bản vòng 2 (điểm 69)");
  });
});
