import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { chapters, type Chapter } from "@/db/schema";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { TextProvider } from "@/lib/ai/types";
import type { CrewJobCtx, CrewRecorder } from "../../../pipeline/crew";
import { lifeAvoidBlock, type LifeAvoid } from "./life-anti-template";
import { lifeBibleSourceKey, type LifeStoryBible, type LifeStoryBibleDraft, type LifeStoryDirection } from "./life-bible";
import { ensureLifeStoryBible } from "./life-architect";
import { runLifeOutlineDoctorRounds } from "./life-outline-rounds";

vi.mock("./life-reference", () => ({ getLifeReference: async () => ({ lesson: "Nhóm mẫu có 5/8 móc đối thoại." }) }));

vi.mock("./life-outline-rounds", () => ({ runLifeOutlineDoctorRounds: vi.fn() }));

vi.mock("@/db", () => ({ db: vi.fn() }));
vi.mock("./life-elder-hold", () => ({
  assertLifeElderSourceWritable: vi.fn(async () => undefined),
  saveWritableChapter: async ({ changes }: { changes: Record<string, unknown> }) => {
    const rows = await db().update(chapters).set(changes).where(undefined).returning();
    if (!rows.length) {
      throw new Error("Source changed");
    }
    return rows[0];
  },
}));
const TITLE = "Bà Mẹ Chồng Lặng Lẽ Rời Đi";
const OUTLINE = "Người kể: tôi — người con dâu\n- Bà bị đuổi khỏi nhà.";
const ctx: CrewJobCtx = { chapterId: 10, seriesId: 1 };

function chapterOf(over: Partial<Chapter> = {}): Chapter {
  return { id: 10, seriesId: 1, number: 3, title: TITLE, outline: OUTLINE, content: "", summary: "", status: "outline", dossier: null, factIssues: null, openingStyle: null, openingGate: null, storyBible: null, elderProfile: null, createdAt: new Date(), updatedAt: new Date(), ...over };
}

function scoredDirection(logline: string, score: number): LifeStoryDirection {
  return { title: "T", logline, conflictAgent: "ai đó", motives: "m", protagonistGoal: "g", confrontations: ["1", "2", "3", "4"], protagonistAction: "a", climax: "c", consequences: "h", ending: "kết", difference: "d", climaxMechanism: "phan-khang", contentGroup: "gia-dinh", tropes: [], scores: { logic: score, depth: score, emotion: score, surprise: score } };
}

const directions = { directions: [scoredDirection("A-thấp", 4), scoredDirection("B-CAO-NHẤT", 9), scoredDirection("C", 5), scoredDirection("D", 6), scoredDirection("E", 7)] };

function draftBible(): LifeStoryBibleDraft {
  const character = (name: string) => ({ name, role: "r", want: "w", need: "n", fear: "f", flaw: "flaw", past: "p", hidden: "h", moralLimit: "m", hardChoice: "c" });
  return {
    characters: [character("Bà Năm"), character("Lan")],
    relationships: [],
    timeline: [],
    facts: [],
    whoKnowsWhat: [],
    secrets: [],
    clues: [],
    twists: [1, 2, 3].map((n) => ({ twist: `t${n}`, setupAct: 1, revealAct: 4 })),
    acts: [1, 2, 3, 4, 5].map((act) => ({ act, goal: "g", events: ["e"] })),
    conflict: { agent: "a", action: "b", motive: "c", benefit: "d", weakness: "e", consequence: "f", response: "g" },
    climaxMechanism: "phan-khang",
    contentGroup: "gia-dinh",
  };
}

function fakeRecorder() {
  const jobs: { role: string; done: ReturnType<typeof vi.fn>; fail: ReturnType<typeof vi.fn> }[] = [];
  const recorder = {
    start: vi.fn(async (role: string) => {
      const handle = { done: vi.fn(async () => undefined), fail: vi.fn(async () => undefined), returned: vi.fn(async () => undefined), skip: vi.fn(async () => undefined) };
      jobs.push({ role, ...handle });
      return handle;
    }),
  } as unknown as CrewRecorder;
  return { recorder, jobs };
}

describe("ensureLifeStoryBible", () => {
  const generateJson = vi.fn();
  const ai = { name: "fake", lastModel: "opus-giả", generateText: vi.fn(), generateJson } as unknown as TextProvider;
  const sets: Record<string, unknown>[] = [];
  let returningRows: unknown[] = [];
  let readBack: unknown[] = [];
  const originalVercel = process.env.VERCEL;

  beforeEach(() => {
    sets.length = 0;
    returningRows = [{ id: 10 }];
    readBack = [];
    generateJson.mockReset();
    vi.mocked(runLifeOutlineDoctorRounds).mockReset();
    vi.mocked(runLifeOutlineDoctorRounds).mockImplementation(async ({ draft }) => ({ bible: draft, score: null, scoreHistory: [], ending: "error" }));
    delete process.env.VERCEL;
    vi.mocked(db).mockImplementation(
      () =>
        ({
          update: () => ({
            set: (patch: Record<string, unknown>) => {
              sets.push(patch);
              return { where: () => ({ returning: async () => returningRows }) };
            },
          }),
          select: () => ({ from: () => ({ where: async () => readBack }) }),
        }) as never,
    );
  });

  afterEach(() => {
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  });

  it("[AC-1] chưa có hồ sơ, ngoài Vercel: đúng 2 lượt AI job story-architect (5 hướng rồi hồ sơ), lưu hồ sơ kèm sourceKey, 1 job story-architect", async () => {
    generateJson.mockResolvedValueOnce(directions).mockResolvedValueOnce(draftBible());
    const { recorder, jobs } = fakeRecorder();

    const bible = await ensureLifeStoryBible({ chapter: chapterOf(), ai, recorder, ctx });

    expect(generateJson).toHaveBeenCalledTimes(2);
    for (const [request] of generateJson.mock.calls) {
      expect(request.job).toBe("story-architect");
      expect(request.prompt).toContain("Nhóm mẫu có 5/8 móc đối thoại.");
    }
    expect(bible?.sourceKey).toBe(lifeBibleSourceKey(TITLE, OUTLINE));
    expect(sets).toHaveLength(1);
    expect(sets[0].storyBible).toEqual(bible);
    expect(jobs.map((j) => j.role)).toEqual(["story-architect"]);
    expect(jobs[0].done).toHaveBeenCalledTimes(1);
    const outcome = jobs[0].done.mock.calls[0][0] as { output: { pickedIndex: number; directions: unknown[]; bible: unknown }; model: string };
    expect(outcome.output.pickedIndex).toBe(1);
    expect(outcome.output.directions).toHaveLength(5);
    // Studio hiển thị toàn văn hồ sơ từ crew_jobs.output.
    expect(outcome.output.bible).toEqual(bible);
    expect(outcome.model).toBe("opus-giả");
  });

  it("LIFE-GEMINI-ARGS: tên nhân vật trùng 10 truyện gần nhất bị đổi tất định trước khi lưu", async () => {
    generateJson.mockResolvedValueOnce(directions).mockResolvedValueOnce(draftBible());
    const avoid: LifeAvoid = { stories: [{ title: "Bà Năm bỏ đi", objects: [], opening: "Mở.", names: ["Năm"] }] };

    const bible = await ensureLifeStoryBible({ chapter: chapterOf(), ai, recorder: fakeRecorder().recorder, ctx, avoid });

    expect(bible?.characters.map((c) => c.name).join(" ")).not.toContain("Năm");
    expect(bible?.characters[1].name).toBe("Lan");
  });

  it("lượt 2 nhận đúng hướng có tổng điểm cao nhất", async () => {
    generateJson.mockResolvedValueOnce(directions).mockResolvedValueOnce(draftBible());
    await ensureLifeStoryBible({ chapter: chapterOf(), ai, recorder: fakeRecorder().recorder, ctx });
    expect(generateJson.mock.calls[1][0].prompt).toContain("B-CAO-NHẤT");
    expect(generateJson.mock.calls[1][0].prompt).not.toContain("A-thấp");
  });

  it("[AC-13] truyền khối đồ vật/câu mở đã dùng vào cả 2 lượt", async () => {
    const avoid: LifeAvoid = { stories: [{ title: "cũ", objects: ["chiếc ví"], opening: "Câu mở đã dùng." }] };
    generateJson.mockResolvedValueOnce(directions).mockResolvedValueOnce(draftBible());
    await ensureLifeStoryBible({ chapter: chapterOf(), ai, recorder: fakeRecorder().recorder, ctx, avoid });
    for (const [request] of generateJson.mock.calls) expect(request.prompt).toContain(lifeAvoidBlock(avoid));
  });

  it("[AC-4, case 13] đã có hồ sơ còn hiệu lực → trả lại, không gọi AI, không ghi DB, không ghi job", async () => {
    const stored: LifeStoryBible = { ...draftBible(), sourceKey: lifeBibleSourceKey(TITLE, OUTLINE) };
    const { recorder, jobs } = fakeRecorder();

    const bible = await ensureLifeStoryBible({ chapter: chapterOf({ storyBible: stored }), ai, recorder, ctx });

    expect(bible).toBe(stored);
    expect(generateJson).not.toHaveBeenCalled();
    expect(sets).toHaveLength(0);
    expect(jobs).toHaveLength(0);
  });

  it("[AC-12, case 25] hồ sơ cũ lệch sourceKey (đã sửa dàn ý) → dựng lại", async () => {
    const stale: LifeStoryBible = { ...draftBible(), sourceKey: "khoá-cũ" };
    generateJson.mockResolvedValueOnce(directions).mockResolvedValueOnce(draftBible());

    const bible = await ensureLifeStoryBible({ chapter: chapterOf({ storyBible: stale }), ai, recorder: fakeRecorder().recorder, ctx });

    expect(generateJson).toHaveBeenCalledTimes(2);
    expect(bible?.sourceKey).toBe(lifeBibleSourceKey(TITLE, OUTLINE));
  });

  it("[AC-11, case 2] chạy trên Vercel → null, không gọi AI, không ghi job", async () => {
    process.env.VERCEL = "1";
    const { recorder, jobs } = fakeRecorder();

    expect(await ensureLifeStoryBible({ chapter: chapterOf(), ai, recorder, ctx })).toBeNull();
    expect(generateJson).not.toHaveBeenCalled();
    expect(jobs).toHaveLength(0);
  });

  it("[case 14] lượt 1 xong nhưng lượt 2 ném lỗi thường → null, không lưu dở, job failed", async () => {
    generateJson.mockResolvedValueOnce(directions).mockRejectedValueOnce(new Error("JSON hỏng"));
    const { recorder, jobs } = fakeRecorder();

    expect(await ensureLifeStoryBible({ chapter: chapterOf(), ai, recorder, ctx })).toBeNull();
    expect(sets).toHaveLength(0);
    expect(jobs[0].fail).toHaveBeenCalledTimes(1);
    expect(jobs[0].done).not.toHaveBeenCalled();
  });

  it("[AC-6, case 15] QuotaExhaustedError cũng chỉ làm job failed và trả null — không ném lên làm dừng daily", async () => {
    generateJson.mockRejectedValueOnce(new QuotaExhaustedError("hết lượt"));
    const { recorder, jobs } = fakeRecorder();

    await expect(ensureLifeStoryBible({ chapter: chapterOf(), ai, recorder, ctx })).resolves.toBeNull();
    expect(jobs[0].fail).toHaveBeenCalledTimes(1);
  });

  it("[case 12] web và daily cùng dựng: update có điều kiện trả 0 dòng → đọc lại hồ sơ bên kia đã lưu, không ghi đè", async () => {
    const theirs: LifeStoryBible = { ...draftBible(), facts: ["của bên kia"], sourceKey: lifeBibleSourceKey(TITLE, OUTLINE) };
    returningRows = [];
    readBack = [{ title: TITLE, outline: OUTLINE, storyBible: theirs }];
    generateJson.mockResolvedValueOnce(directions).mockResolvedValueOnce(draftBible());

    const bible = await ensureLifeStoryBible({ chapter: chapterOf(), ai, recorder: fakeRecorder().recorder, ctx });

    expect(bible).toBe(theirs);
    expect(sets).toHaveLength(1);
  });

  it("[AC-1, AC-4] sau khi dựng hồ sơ nháp: chấm dàn ý với đúng bản nháp, ai, recorder, ctx; lưu bản vòng chấm trả về, summary job story-architect có điểm dàn ý cuối", async () => {
    const improved = { ...draftBible(), facts: ["bản đã sửa dàn ý"] };
    vi.mocked(runLifeOutlineDoctorRounds).mockResolvedValue({ bible: improved, score: 88, scoreHistory: [70, 88], ending: "round-limit" });
    generateJson.mockResolvedValueOnce(directions).mockResolvedValueOnce(draftBible());
    const { recorder, jobs } = fakeRecorder();

    const bible = await ensureLifeStoryBible({ chapter: chapterOf(), ai, recorder, ctx });

    expect(runLifeOutlineDoctorRounds).toHaveBeenCalledWith(expect.objectContaining({ draft: draftBible(), ai, recorder, ctx, story: expect.objectContaining({ title: TITLE, outline: OUTLINE, number: 3 }) }));
    expect(bible?.facts).toEqual(["bản đã sửa dàn ý"]);
    expect(sets[0].storyBible).toEqual(bible);
    const outcome = jobs[0].done.mock.calls[0][0] as { summary: string };
    expect(outcome.summary).toContain("Dàn ý 88/100");
  });

  it("[AC-3] vòng chấm không ra điểm (lỗi AI): vẫn lưu bản nháp gốc, summary không bịa điểm", async () => {
    generateJson.mockResolvedValueOnce(directions).mockResolvedValueOnce(draftBible());
    const { recorder, jobs } = fakeRecorder();

    const bible = await ensureLifeStoryBible({ chapter: chapterOf(), ai, recorder, ctx });

    expect(bible?.sourceKey).toBe(lifeBibleSourceKey(TITLE, OUTLINE));
    expect((jobs[0].done.mock.calls[0][0] as { summary: string }).summary).not.toContain("/100");
  });

  it("[vòng 2] truyền avoid vào vòng chấm dàn ý; output job ghi hồ sơ đã sửa và trạng thái Outline Doctor", async () => {
    const avoid: LifeAvoid = { stories: [{ title: "cũ", objects: ["chiếc ví"], opening: "Câu mở đã dùng." }] };
    vi.mocked(runLifeOutlineDoctorRounds).mockResolvedValue({ bible: { ...draftBible(), facts: ["đã sửa"] }, score: 88, scoreHistory: [70, 88], ending: "round-limit" });
    generateJson.mockResolvedValueOnce(directions).mockResolvedValueOnce(draftBible());
    const { recorder, jobs } = fakeRecorder();

    await ensureLifeStoryBible({ chapter: chapterOf(), ai, recorder, ctx, avoid });

    expect(vi.mocked(runLifeOutlineDoctorRounds).mock.calls[0][0].story.avoid).toBe(avoid);
    const outcome = jobs[0].done.mock.calls[0][0] as { output: { outline: unknown } };
    expect(outcome.output.outline).toEqual({ revised: true, score: 88, scoreHistory: [70, 88], ending: "round-limit" });
  });
});

