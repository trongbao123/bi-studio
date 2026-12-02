import { describe, expect, it, vi, beforeEach } from "vitest";
import { db } from "@/db";
import { chapters, series, type Chapter, type Series } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import type { CrewJobCtx, CrewRecorder } from "../../../pipeline/crew";

// `writeChapterStep` gọi `db()` nhiều kiểu truy vấn khác nhau (getChapter, getSeries, previousChapters,
// loadLifeAvoid, update) — giả `@/db` bằng 1 object chain tối giản, phân biệt theo bảng (`.from(table)`) và
// có/không `cols` ở `select(cols)` (có cols = truy vấn gọn previousChapters/loadLifeAvoid, không có = lấy cả dòng).
vi.mock("@/db", () => ({ db: vi.fn() }));
vi.mock("@/lib/ai", () => ({ textProvider: vi.fn() }));

type DbState = { chapter: Chapter; series: Series; updates: Record<string, unknown>[] };

function rowsFor(state: DbState, table: unknown, cols: unknown): unknown[] {
  if (table === chapters) return cols ? [] : [state.chapter];
  if (table === series) return [state.series];
  return [];
}

/** Chain truy vấn giả — `await db().select(...).from(...).where(...).orderBy(...).limit(...)` resolve đúng rows theo bảng. */
function fakeDb(state: DbState) {
  return {
    select: (cols?: unknown) => ({
      from: (table: unknown) => {
        const rows = rowsFor(state, table, cols);
        const chain: PromiseLike<unknown[]> & Record<string, unknown> = {
          where: () => chain,
          orderBy: () => chain,
          limit: () => chain,
          then: (resolve: (v: unknown[]) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(rows).then(resolve, reject),
        } as never;
        return chain;
      },
    }),
    update: () => ({
      set: (patch: Record<string, unknown>) => {
        state.updates.push(patch);
        Object.assign(state.chapter, patch);
        return { where: async () => undefined };
      },
    }),
  };
}

/** `CrewRecorder` giả: ghi lại role/ctx theo đúng thứ tự `start`, mỗi lượt có tay cầm spy riêng (không gộp nhiều job cùng role). */
function fakeRecorder() {
  const jobs: { role: string; ctx: CrewJobCtx; done: ReturnType<typeof vi.fn>; returned: ReturnType<typeof vi.fn>; fail: ReturnType<typeof vi.fn> }[] = [];
  const recorder = {
    start: vi.fn(async (role: string, ctx: CrewJobCtx) => {
      const handle = { done: vi.fn(async () => undefined), returned: vi.fn(async () => undefined), fail: vi.fn(async () => undefined), skip: vi.fn(async () => undefined) };
      jobs.push({ role, ctx, ...handle });
      return handle;
    }),
  } as unknown as CrewRecorder;
  return { recorder, jobs };
}

function lifeSeries(): Series {
  return {
    id: 1,
    title: "Truyện test",
    genre: "Chuyện đời",
    premise: "",
    bible: "",
    style: "",
    targetWords: 4000,
    autopilot: false,
    autoApprove: false,
    chaptersPerDay: 2,
    episodeChapters: 0,
    ttsVoice: "Algenib",
    makeShort: true,
    autoPublish: true,
    channel: "main",
    voiceStyle: "",
    createdAt: new Date(),
  };
}

function lifeChapter(): Chapter {
  return {
    id: 10,
    seriesId: 1,
    number: 1,
    title: "Chương test",
    outline: "dàn ý",
    content: "",
    summary: "",
    status: "outline",
    dossier: null,
    factIssues: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

const draft = "Đoạn 0 kể chuyện đời.\n\nĐoạn 1 kể chuyện đời.";

describe("writeChapterStep — vòng Critic + Script Editor toàn kịch bản (Task 17, mode start)", () => {
  let state: DbState;
  const generateText = vi.fn();
  const generateJson = vi.fn();

  beforeEach(() => {
    state = { chapter: lifeChapter(), series: lifeSeries(), updates: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);
    generateText.mockReset().mockResolvedValue(draft);
    generateJson.mockReset();
    vi.mocked(textProvider).mockReset().mockReturnValue({ name: "fake", lastModel: "fake-model", generateText, generateJson } as never);
  });

  it("Critic góp ý → Script Editor chỉ sửa đoạn bị chê, bản sửa được lưu + ghi crew_jobs critic/script-editor", async () => {
    generateJson
      .mockResolvedValueOnce({ pass: true, failed: [], note: "" }) // chấm mở đầu (polishOpening) — đạt ngay
      .mockResolvedValueOnce({ score: 55, issues: [{ para: 0, kind: "hook", note: "mở đầu yếu" }] }) // critiqueScript
      .mockResolvedValueOnce({ paragraphs: [{ para: 0, text: "Đoạn 0 đã sửa theo Critic." }] }); // reviseScript

    const { recorder, jobs } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const r = await writeChapterStep(10, "start", recorder);

    const expected = "Đoạn 0 đã sửa theo Critic.\n\nĐoạn 1 kể chuyện đời.";
    expect(state.chapter.content).toBe(expected);
    expect(state.updates.some((u) => u.content === expected)).toBe(true);
    expect(r.warning).toBeNull();

    const roles = jobs.map((j) => j.role);
    expect(roles).toEqual(["script-editor", "critic", "script-editor"]);
    const criticJob = jobs[1];
    expect(criticJob.done).toHaveBeenCalledWith(expect.objectContaining({ score: 55, model: "fake-model" }));
    const revisionJob = jobs[2];
    expect(revisionJob.done).toHaveBeenCalledWith(expect.objectContaining({ model: "fake-model" }));
    expect(revisionJob.returned).not.toHaveBeenCalled();
  });

  it("Critic lỗi (AI hỏng) → giữ nguyên kịch bản vừa viết, không chặn chương, critic job ghi failed", async () => {
    generateJson
      .mockResolvedValueOnce({ pass: true, failed: [], note: "" }) // chấm mở đầu — đạt ngay
      .mockRejectedValueOnce(new Error("Codex CLI lỗi hạ tầng")); // critiqueScript ném lỗi

    const { recorder, jobs } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const r = await writeChapterStep(10, "start", recorder);

    expect(state.chapter.content).toBe(draft);
    expect(r.warning).toBeNull();

    const roles = jobs.map((j) => j.role);
    expect(roles).toEqual(["script-editor", "critic", "script-editor"]);
    expect(jobs[1].fail).toHaveBeenCalledTimes(1);
    expect(jobs[2].done).toHaveBeenCalledWith(expect.objectContaining({ summary: "Không góp ý, giữ nguyên kịch bản" }));
  });
});
