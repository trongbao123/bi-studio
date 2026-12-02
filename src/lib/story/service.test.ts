import { describe, expect, it, vi, beforeEach } from "vitest";
import { db } from "@/db";
import { chapters, series, type Chapter, type Series } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import type { CrewJobCtx, CrewRecorder } from "../../../pipeline/crew";

// `writeChapterStep` gọi `db()` nhiều kiểu truy vấn khác nhau (getChapter, getSeries, update) — giả `@/db`
// bằng 1 object chain tối giản, phân biệt theo bảng (`.from(table)`).
vi.mock("@/db", () => ({ db: vi.fn() }));
vi.mock("@/lib/ai", () => ({ textProvider: vi.fn() }));

type DbState = { chapter: Chapter; series: Series; updates: Record<string, unknown>[] };

function rowsFor(state: DbState, table: unknown): unknown[] {
  if (table === chapters) return [state.chapter];
  if (table === series) return [state.series];
  return [];
}

/** Chain truy vấn giả — `await db().select(...).from(...).where(...).orderBy(...).limit(...)` resolve đúng rows theo bảng. */
function fakeDb(state: DbState) {
  return {
    select: () => ({
      from: (table: unknown) => {
        const rows = rowsFor(state, table);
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

/** Chương ĐÃ qua nhiều lượt viết tiếp trước đó (start + continue) — content ở đây là bản đầy đủ, mô phỏng
 * đúng tình huống "chương nhiều lượt" trước khi gọi `writeChapterStep(id, "finish")`. */
function multiPassLifeChapter(content: string): Chapter {
  return {
    id: 10,
    seriesId: 1,
    number: 1,
    title: "Chương test",
    outline: "dàn ý",
    content,
    summary: "",
    status: "outline",
    dossier: null,
    factIssues: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

const fullText = "Đoạn 0 kể chuyện đời.\n\nĐoạn 1 kể chuyện đời.\n\nĐoạn 2 kể chuyện đời.";

describe("writeChapterStep — vòng Critic + Script Editor toàn kịch bản chạy ở lượt finish (Task 17)", () => {
  let state: DbState;
  const generateText = vi.fn();
  const generateJson = vi.fn();
  const provider = { name: "fake", lastModel: "", generateText, generateJson };

  beforeEach(() => {
    state = { chapter: multiPassLifeChapter(fullText), series: lifeSeries(), updates: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);
    generateText.mockReset().mockResolvedValue("tóm tắt giả");
    generateJson.mockReset();
    provider.lastModel = "";
    vi.mocked(textProvider).mockReset().mockReturnValue(provider as never);
  });

  it("chương nhiều lượt viết tiếp: Critic chấm đúng 1 lần ở finish, trên CẢ kịch bản (không chấm từng lượt continue)", async () => {
    generateJson
      .mockImplementationOnce(async () => {
        provider.lastModel = "critic-model";
        return { score: 55, issues: [{ para: 1, kind: "pacing", note: "đoạn giữa chậm" }] };
      })
      .mockImplementationOnce(async () => {
        provider.lastModel = "editor-model";
        return { paragraphs: [{ para: 1, text: "Đoạn 1 đã sửa theo Critic." }] };
      });

    const { recorder, jobs } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const r = await writeChapterStep(10, "finish", recorder);

    const expected = "Đoạn 0 kể chuyện đời.\n\nĐoạn 1 đã sửa theo Critic.\n\nĐoạn 2 kể chuyện đời.";
    expect(state.chapter.content).toBe(expected);
    expect(state.chapter.status).toBe("draft");
    expect(r.warning).toBeNull();

    // Critic chỉ 1 lượt critiqueScript + 1 lượt reviseScript (không lặp theo số lượt continue đã viết trước đó).
    expect(generateJson).toHaveBeenCalledTimes(2);
    const critiquePrompt = (generateJson.mock.calls[0][0] as { prompt: string }).prompt;
    expect(critiquePrompt).toContain("[0] Đoạn 0 kể chuyện đời.");
    expect(critiquePrompt).toContain("[2] Đoạn 2 kể chuyện đời.");

    const roles = jobs.map((j) => j.role);
    expect(roles).toEqual(["critic", "script-editor"]);
    expect(jobs[0].done).toHaveBeenCalledWith(expect.objectContaining({ score: 55, model: "critic-model" }));
    expect(jobs[1].done).toHaveBeenCalledWith(expect.objectContaining({ model: "editor-model" }));
    expect(jobs[1].returned).not.toHaveBeenCalled();
  });

  it("Critic lỗi (AI hỏng) ở finish → giữ nguyên kịch bản đầy đủ, vẫn chốt sang draft, critic job ghi failed", async () => {
    generateJson.mockRejectedValueOnce(new Error("Codex CLI lỗi hạ tầng")); // critiqueScript ném lỗi

    const { recorder, jobs } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const r = await writeChapterStep(10, "finish", recorder);

    expect(state.chapter.content).toBe(fullText);
    expect(state.chapter.status).toBe("draft");
    // Lỗi AI (không phải quota) cũng phải có cảnh báo, không còn `null` — nếu không, màn Studio sẽ không biết Critic đã hỏng.
    expect(r.warning).toMatch(/lỗi/);

    const roles = jobs.map((j) => j.role);
    expect(roles).toEqual(["critic", "script-editor"]);
    expect(jobs[0].fail).toHaveBeenCalledTimes(1);
    // Script Editor phải báo ĐÚNG lý do (Critic lỗi) qua `returned`, không phải `done` với tóm tắt "Không góp ý" (như
    // không có vấn đề gì) — nhầm vậy sẽ khiến reviewer/Studio hiểu sai là kịch bản sạch trong khi Critic chưa chấm được.
    expect(jobs[1].returned).toHaveBeenCalledWith(expect.stringMatching(/lỗi/));
    expect(jobs[1].done).not.toHaveBeenCalled();
  });
});
