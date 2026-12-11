import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { db } from "@/db";
import { chapters, series, type Chapter, type Series } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { HISTORY_GENRE } from "@/lib/story/history";
import type { CrewJobCtx, CrewRecorder } from "../../../pipeline/crew";
import { notify } from "@/lib/notify";
import { ensureLifeStoryBible } from "./life-architect";
import { LIFE_DOCTOR_RUBRIC } from "./life-doctor";
import { lifeBibleSourceKey, type LifeStoryBible } from "./life-bible";

// `writeChapterStep` gọi `db()` nhiều kiểu truy vấn khác nhau (getChapter, getSeries, update) — giả `@/db`
// bằng 1 object chain tối giản, phân biệt theo bảng (`.from(table)`).
vi.mock("@/db", () => ({ db: vi.fn() }));
vi.mock("@/lib/ai", () => ({ textProvider: vi.fn() }));
vi.mock("@/lib/notify", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/notify")>()), notify: vi.fn(async () => true) }));
vi.mock("./life-architect", () => ({ ensureLifeStoryBible: vi.fn(async () => null) }));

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
 * đúng tình huống "chương nhiều lượt" trước khi gọi `writeChapterStep(id, "finish")`. `openingGate` mặc định
 * null (mở đầu đã đạt ở lượt "start") — truyền "pending"/"blocked" để mô phỏng cổng LIFE-OPENING-GATE.
 * `dossier` mặc định null, truyền hồ sơ tư liệu cho test kênh lịch sử. */
function multiPassLifeChapter(content: string, openingGate: Chapter["openingGate"] = null, dossier: Chapter["dossier"] = null): Chapter {
  return {
    id: 10,
    seriesId: 1,
    number: 1,
    title: "Chương test",
    outline: "dàn ý",
    content,
    summary: "",
    status: "outline",
    dossier,
    factIssues: null,
    openingGate,
    storyBible: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

const fullText = "Đoạn 0 kể chuyện đời.\n\nĐoạn 1 kể chuyện đời.\n\nĐoạn 2 kể chuyện đời.";

/** Kết quả Script Doctor có bảng điểm cộng đúng `total` (đổ dần vào các trục theo trần), kèm góp ý theo đoạn. */
function doctorVerdict(total: number, issues: { para: number; kind: string; note: string }[] = []) {
  let remaining = total;
  const breakdown: Record<string, number> = {};
  for (const axis of LIFE_DOCTOR_RUBRIC) {
    breakdown[axis.id] = Math.min(axis.max, remaining);
    remaining -= breakdown[axis.id];
  }
  return { breakdown, findings: [{ location: "toàn truyện", problem: `tổng ${total}`, severity: "major", fix: "sửa" }], disqualifiers: [], bibleConflicts: [], issues };
}

describe("writeChapterStep — Script Doctor + Script Editor toàn kịch bản chuyện đời chạy ở lượt finish (AC-7, AC-8)", () => {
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

  it("chương nhiều lượt viết tiếp: Doctor đạt ngưỡng 80 ngay lượt 1 ở finish, trên CẢ kịch bản (không chấm từng lượt continue), không chặn dựng", async () => {
    generateJson
      .mockImplementationOnce(async () => {
        provider.lastModel = "critic-model";
        return doctorVerdict(80, [{ para: 1, kind: "pacing", note: "đoạn giữa chậm" }]);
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
    expect(r.blocked).toBe(false);

    // Đạt ngưỡng ngay vòng 1: chỉ 1 lượt critiqueScript + 1 lượt reviseScript (không lặp vòng 2, không chấm từng lượt continue).
    expect(generateJson).toHaveBeenCalledTimes(2);
    const critiquePrompt = (generateJson.mock.calls[0][0] as { prompt: string }).prompt;
    expect(critiquePrompt).toContain("[0] Đoạn 0 kể chuyện đời.");
    expect(critiquePrompt).toContain("[2] Đoạn 2 kể chuyện đời.");

    const roles = jobs.map((j) => j.role);
    expect(roles).toEqual(["critic", "script-editor"]);
    expect(jobs[0].done).toHaveBeenCalledWith(expect.objectContaining({ score: 80, model: "critic-model" }));
    expect(jobs[1].done).toHaveBeenCalledWith(expect.objectContaining({ model: "editor-model" }));
    expect(jobs[1].returned).not.toHaveBeenCalled();
  });

  it("[AC-7] Doctor dưới 80 ở lượt 1, Script Editor sửa rồi Doctor chấm lại bản đã sửa đạt ở lượt 2 → không chặn dựng, job ghi bảng điểm", async () => {
    generateJson
      .mockImplementationOnce(async () => {
        provider.lastModel = "critic-model";
        return doctorVerdict(78, [{ para: 1, kind: "pacing", note: "đoạn giữa chậm" }]);
      })
      .mockImplementationOnce(async () => {
        provider.lastModel = "editor-model";
        return { paragraphs: [{ para: 1, text: "Đoạn 1 đã sửa theo Critic." }] };
      })
      .mockImplementationOnce(async () => {
        provider.lastModel = "critic-model-2";
        return doctorVerdict(85);
      });

    const { recorder, jobs } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const r = await writeChapterStep(10, "finish", recorder);

    expect(r.warning).toBeNull();
    expect(r.blocked).toBe(false);
    // Vòng 2 Critic chấm lại trên BẢN ĐÃ SỬA (không gọi reviseScript thêm vì vòng 2 không góp ý).
    expect(generateJson).toHaveBeenCalledTimes(3);
    const round2Prompt = (generateJson.mock.calls[2][0] as { prompt: string }).prompt;
    expect(round2Prompt).toContain("Đoạn 1 đã sửa theo Critic.");

    const roles = jobs.map((j) => j.role);
    expect(roles).toEqual(["critic", "script-editor", "critic", "script-editor"]);
    expect(jobs[0].done).toHaveBeenCalledWith(expect.objectContaining({ score: 78, output: expect.objectContaining({ breakdown: expect.any(Object), reasons: ["[major] toàn truyện — tổng 78 → sửa"] }) }));
    expect(jobs[2].done).toHaveBeenCalledWith(expect.objectContaining({ score: 85 }));
  });

  it("[AC-8] Doctor vẫn dưới 70 sau 3 lượt chấm → BLOCKED, không tự dựng", async () => {
    const fix = (n: number) => ({ paragraphs: [{ para: 1, text: `Đoạn 1 sửa lần ${n}.` }] });
    const complaint = [{ para: 1, kind: "pacing", note: "chậm" }];
    generateJson
      .mockResolvedValueOnce(doctorVerdict(50, complaint))
      .mockResolvedValueOnce(fix(1))
      .mockResolvedValueOnce(doctorVerdict(60, complaint))
      .mockResolvedValueOnce(fix(2))
      .mockResolvedValueOnce(doctorVerdict(65, complaint))
      .mockResolvedValueOnce(fix(3));

    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const r = await writeChapterStep(10, "finish", recorder);

    expect(r.blocked).toBe(true);
    expect(r.warning).toBe("Script Doctor chấm 65/100 (dưới 70) sau 3 lượt chấm");
    expect(generateJson).toHaveBeenCalledTimes(6);
    expect(state.chapter.status).toBe("draft");
    expect(state.chapter.openingGate).toEqual({ status: "blocked", reason: expect.stringContaining("65") });
  });

  it("[AC-8] điểm cuối 75 (70–79) → gate null, trả warning 'đã cho qua' và báo Telegram, không blocked", async () => {
    const complaint = [{ para: 1, kind: "pacing", note: "chậm" }];
    generateJson
      .mockResolvedValueOnce(doctorVerdict(75, complaint))
      .mockResolvedValueOnce({ paragraphs: [{ para: 1, text: "Đoạn 1 sửa lần 1." }] })
      .mockResolvedValueOnce(doctorVerdict(75, complaint))
      .mockResolvedValueOnce({ paragraphs: [{ para: 1, text: "Đoạn 1 sửa lần 2." }] })
      .mockResolvedValueOnce(doctorVerdict(75, complaint))
      .mockResolvedValueOnce({ paragraphs: [{ para: 1, text: "Đoạn 1 sửa lần 3." }] });
    vi.mocked(notify).mockClear();

    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const r = await writeChapterStep(10, "finish", recorder);

    expect(r.blocked).toBe(false);
    expect(r.openingGate).toBeNull();
    expect(state.chapter.openingGate).toBeNull();
    expect(r.warning).toBe("Script Doctor chấm 75/100 — dưới 80, đã cho qua");
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("đã cho qua"));
  });

  it("mở đầu đã trượt (blocked) mà Doctor chấm 75 → vẫn blocked, KHÔNG báo 'đã cho qua' (tránh 2 tin mâu thuẫn)", async () => {
    state.chapter.openingGate = { status: "blocked", reason: "mở đầu kể lý lịch" };
    const complaint = [{ para: 1, kind: "pacing", note: "chậm" }];
    generateJson
      .mockResolvedValueOnce(doctorVerdict(75, complaint))
      .mockResolvedValueOnce({ paragraphs: [{ para: 1, text: "Đoạn 1 sửa lần 1." }] })
      .mockResolvedValueOnce(doctorVerdict(75, complaint))
      .mockResolvedValueOnce({ paragraphs: [{ para: 1, text: "Đoạn 1 sửa lần 2." }] })
      .mockResolvedValueOnce(doctorVerdict(75, complaint))
      .mockResolvedValueOnce({ paragraphs: [{ para: 1, text: "Đoạn 1 sửa lần 3." }] });
    vi.mocked(notify).mockClear();

    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const r = await writeChapterStep(10, "finish", recorder);

    expect(r.blocked).toBe(true);
    expect(notify).not.toHaveBeenCalledWith(expect.stringContaining("đã cho qua"));
  });

  it("[AC-7, case 3] chương chưa có hồ sơ: Doctor chấm bỏ phần đối chiếu hồ sơ; có hồ sơ còn hiệu lực thì prompt Doctor mang hồ sơ", async () => {
    generateJson.mockResolvedValue(doctorVerdict(90));
    const { writeChapterStep } = await import("./service");
    await writeChapterStep(10, "finish", fakeRecorder().recorder);
    const withoutBible = (generateJson.mock.calls[0][0] as { prompt: string }).prompt;
    expect(withoutBible).toContain("bỏ phần đối chiếu hồ sơ");

    generateJson.mockClear();
    const bible: LifeStoryBible = { characters: [], relationships: [], timeline: [], facts: ["SỰ-THẬT-HỒ-SƠ"], whoKnowsWhat: [], secrets: [], clues: [], twists: [], acts: [], sourceKey: lifeBibleSourceKey("Chương test", "dàn ý") };
    state.chapter = { ...state.chapter, storyBible: bible };
    await writeChapterStep(10, "finish", fakeRecorder().recorder);
    expect((generateJson.mock.calls[0][0] as { prompt: string }).prompt).toContain("SỰ-THẬT-HỒ-SƠ");
  });

  it("Critic lỗi (AI hỏng) ở finish → giữ nguyên kịch bản đầy đủ, vẫn chốt sang draft, critic job ghi failed, BLOCKED (AC-2/AC-4: không im lặng cho qua)", async () => {
    generateJson.mockRejectedValueOnce(new Error("Codex CLI lỗi hạ tầng")); // critiqueScript ném lỗi

    const { recorder, jobs } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const r = await writeChapterStep(10, "finish", recorder);

    expect(state.chapter.content).toBe(fullText);
    expect(state.chapter.status).toBe("draft");
    // Lỗi AI (không phải quota) cũng phải có cảnh báo, không còn `null` — nếu không, màn Studio sẽ không biết Critic đã hỏng.
    expect(r.warning).toMatch(/lỗi/);
    expect(r.blocked).toBe(true);
    // Critic lỗi không có điểm để so ngưỡng → KHÔNG lặp thêm vòng (tốn AI vô ích khi đã hỏng hạ tầng).
    expect(generateJson).toHaveBeenCalledTimes(1);

    const roles = jobs.map((j) => j.role);
    expect(roles).toEqual(["critic", "script-editor"]);
    expect(jobs[0].fail).toHaveBeenCalledTimes(1);
    // Script Editor phải báo ĐÚNG lý do (Critic lỗi) qua `returned`, không phải `done` với tóm tắt "Không góp ý" (như
    // không có vấn đề gì) — nhầm vậy sẽ khiến reviewer/Studio hiểu sai là kịch bản sạch trong khi Critic chưa chấm được.
    expect(jobs[1].returned).toHaveBeenCalledWith(expect.stringMatching(/lỗi/));
    expect(jobs[1].done).not.toHaveBeenCalled();
  });

  it("[review round 1 #4] Critic hết quota giữa vòng ở finish → PENDING (KHÔNG blocked vĩnh viễn), dừng ngay không lặp vòng 2", async () => {
    generateJson.mockRejectedValueOnce(new QuotaExhaustedError("hết lượt")); // critiqueScript ném QuotaExhaustedError

    const { recorder, jobs } = fakeRecorder();
    const { hasUnresolvedOpeningGate, writeChapterStep } = await import("./service");
    const r = await writeChapterStep(10, "finish", recorder);

    expect(state.chapter.content).toBe(fullText);
    expect(state.chapter.status).toBe("draft");
    expect(r.warning).toBeNull();
    expect(r.blocked).toBe(false);
    expect(r.openingGate).toEqual({ status: "pending", reason: null });
    expect(state.chapter.openingGate).toEqual({ status: "pending", reason: null });
    // Hết quota → dừng ngay, không lặp vòng 2 (tốn thêm quota vô ích khi đã hết).
    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(jobs.map((j) => j.role)).toEqual(["critic", "script-editor"]);
    expect(jobs[0].fail).toHaveBeenCalledTimes(1);
    expect(jobs[1].fail).toHaveBeenCalledTimes(1);
    // [review round 2 #R2-1] "pending" vẫn phải chặn tự duyệt/dựng — chỉ so `r.blocked` (false) sẽ lách cổng
    // ngược: caller (writeSeries/startNextHistoryVideo) PHẢI dùng `hasUnresolvedOpeningGate([r])`, không phải `!r.blocked`.
    expect(hasUnresolvedOpeningGate([r])).toBe(true);
  });
});

/** Đoạn 320 từ (≥ OPENING_WORDS mặc định 300) làm "mở đầu" hợp lệ cho cổng mở đầu (không rơi vào nhánh "mở đầu quá dài, không cắt được"). */
const openingDraft = `${Array(320).fill("từ").join(" ")}\n\nthân chương`;

describe("writeChapterStep — cổng mở đầu ở lượt start (LIFE-OPENING-GATE AC-1/AC-2/AC-3)", () => {
  let state: DbState;
  const generateText = vi.fn();
  const generateJson = vi.fn();
  const provider = { name: "fake", lastModel: "", generateText, generateJson };
  const originalVercel = process.env.VERCEL;

  beforeEach(() => {
    // Tiên hiệp (không history/life): tránh nhánh loadLifeAvoid/dossier không liên quan tới cổng mở đầu đang test.
    state = { chapter: multiPassLifeChapter(""), series: { ...lifeSeries(), genre: "Tiên hiệp" }, updates: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);
    generateText.mockReset();
    generateJson.mockReset();
    provider.lastModel = "";
    vi.mocked(textProvider).mockReset().mockReturnValue(provider as never);
    delete process.env.VERCEL;
  });

  afterEach(() => {
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  });

  it("[AC-1] trượt mãi hết lượt viết lại → BLOCKED, chương giữ ở outline (không tự đưa vào dựng)", async () => {
    generateText.mockResolvedValueOnce(openingDraft).mockResolvedValueOnce("mở đầu viết lại 1").mockResolvedValueOnce("mở đầu viết lại 2");
    generateJson
      .mockResolvedValueOnce({ pass: false, failed: [0], note: "" })
      .mockResolvedValueOnce({ pass: false, failed: [0], note: "" })
      .mockResolvedValueOnce({ pass: false, failed: [0], note: "" });

    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const r = await writeChapterStep(10, "start", recorder);

    expect(r.blocked).toBe(true);
    expect(r.warning).toMatch(/chưa đạt/);
    expect(state.chapter.status).toBe("outline");
    expect(state.chapter.openingGate).toEqual({ status: "blocked", reason: expect.stringContaining("chưa đạt") });
  });

  it("[AC-2] biên tập viên AI lỗi (không phải hết quota) khi chấm mở đầu → BLOCKED, không bao giờ coi là đạt", async () => {
    generateText.mockResolvedValueOnce(openingDraft);
    generateJson.mockRejectedValueOnce(new Error("mạng lỗi"));

    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const r = await writeChapterStep(10, "start", recorder);

    expect(r.blocked).toBe(true);
    expect(r.warning).toMatch(/lỗi/);
    expect(state.chapter.status).toBe("outline");
  });

  it("[review round 1 #3] hết quota giữa gradeOpening ở lượt start → ném QuotaExhaustedError NHƯNG DB đã ghi 'pending' TRƯỚC (không lọt cổng ở lượt continue sau, vốn không chấm lại mở đầu)", async () => {
    generateText.mockResolvedValueOnce(openingDraft);
    generateJson.mockRejectedValueOnce(new QuotaExhaustedError("hết lượt"));

    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    await expect(writeChapterStep(10, "start", recorder)).rejects.toBeInstanceOf(QuotaExhaustedError);

    expect(state.chapter.openingGate).toEqual({ status: "pending", reason: null });
    expect(state.chapter.status).toBe("outline");
  });

  it("[AC-3] viết trên Vercel → bỏ qua chấm mở đầu, đánh dấu PENDING (chưa chấm, KHÔNG phải trượt, không gọi AI chấm)", async () => {
    process.env.VERCEL = "1";
    generateText.mockResolvedValueOnce(openingDraft);

    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const r = await writeChapterStep(10, "start", recorder);

    expect(r.blocked).toBe(false);
    expect(r.warning).toBeNull();
    expect(generateJson).not.toHaveBeenCalled();
    expect(state.chapter.openingGate).toEqual({ status: "pending", reason: null });
  });

  it("đạt ngay thì không chặn, openingGate null", async () => {
    generateText.mockResolvedValueOnce(openingDraft);
    generateJson.mockResolvedValueOnce({ pass: true, failed: [], note: "" });

    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const r = await writeChapterStep(10, "start", recorder);

    expect(r.blocked).toBe(false);
    expect(r.warning).toBeNull();
    expect(state.chapter.openingGate).toBeNull();
  });
});

describe("regradeOpeningGate (LIFE-OPENING-GATE AC-3) — chấm bù chương 'draft' từng bị bỏ qua chấm trên Vercel", () => {
  let state: DbState;
  const generateText = vi.fn();
  const generateJson = vi.fn();
  const provider = { name: "fake", lastModel: "", generateText, generateJson };
  const originalVercel = process.env.VERCEL;

  beforeEach(() => {
    generateText.mockReset();
    generateJson.mockReset();
    vi.mocked(textProvider).mockReset().mockReturnValue(provider as never);
    delete process.env.VERCEL;
  });

  afterEach(() => {
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  });

  it("không phải 'pending' → không làm gì (ran: false), không gọi AI", async () => {
    state = { chapter: multiPassLifeChapter(openingDraft, null), series: { ...lifeSeries(), genre: "Tiên hiệp" }, updates: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);

    const { regradeOpeningGate } = await import("./service");
    const r = await regradeOpeningGate(10);

    expect(r).toEqual({ ran: false, blocked: false });
    expect(generateText).not.toHaveBeenCalled();
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("'pending' nhưng vẫn đang chạy trên Vercel → chưa chấm bù được, giữ nguyên (ran: false)", async () => {
    process.env.VERCEL = "1";
    state = { chapter: multiPassLifeChapter(openingDraft, { status: "pending", reason: null }), series: { ...lifeSeries(), genre: "Tiên hiệp" }, updates: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);

    const { regradeOpeningGate } = await import("./service");
    const r = await regradeOpeningGate(10);

    expect(r).toEqual({ ran: false, blocked: false });
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("'pending' ngoài Vercel: chấm bù mở đầu đạt ngay → gỡ cổng, chương đủ điều kiện dựng", async () => {
    state = { chapter: multiPassLifeChapter(openingDraft, { status: "pending", reason: null }), series: { ...lifeSeries(), genre: "Tiên hiệp" }, updates: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);
    generateJson.mockResolvedValueOnce({ pass: true, failed: [], note: "" });

    const { regradeOpeningGate } = await import("./service");
    const r = await regradeOpeningGate(10);

    expect(r).toEqual({ ran: true, blocked: false });
    expect(state.chapter.openingGate).toBeNull();
  });

  it("[AC-16] chuyện đời 'pending' ngoài Vercel: chấm bù dùng Script Doctor — điểm 70–79 qua kèm cảnh báo, gỡ cổng", async () => {
    state = { chapter: multiPassLifeChapter("Mở đầu rất ngắn.", { status: "pending", reason: null }), series: lifeSeries(), updates: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);
    const complaint = [{ para: 0, kind: "pacing", note: "chậm" }];
    generateJson
      .mockResolvedValueOnce({ pass: true, failed: [], note: "" }) // chấm mở đầu
      .mockResolvedValueOnce(doctorVerdict(76, complaint))
      .mockResolvedValueOnce({ paragraphs: [{ para: 0, text: "đoạn 0 sửa 1" }] })
      .mockResolvedValueOnce(doctorVerdict(76, complaint))
      .mockResolvedValueOnce({ paragraphs: [{ para: 0, text: "đoạn 0 sửa 2" }] })
      .mockResolvedValueOnce(doctorVerdict(76, complaint))
      .mockResolvedValueOnce({ paragraphs: [{ para: 0, text: "đoạn 0 sửa 3" }] });

    const { regradeOpeningGate } = await import("./service");
    const r = await regradeOpeningGate(10);

    expect(r).toEqual({ ran: true, blocked: false });
    expect(state.chapter.openingGate).toBeNull();
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("Script Doctor chấm 76/100"));
  });

  it("'pending' ngoài Vercel: chấm bù vẫn trượt → BLOCKED", async () => {
    state = { chapter: multiPassLifeChapter(openingDraft, { status: "pending", reason: null }), series: { ...lifeSeries(), genre: "Tiên hiệp" }, updates: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);
    generateText.mockResolvedValue("mở đầu viết lại"); // polishOpening viết lại 2 lần giữa các lượt chấm trượt
    generateJson
      .mockResolvedValueOnce({ pass: false, failed: [0], note: "" })
      .mockResolvedValueOnce({ pass: false, failed: [0], note: "" })
      .mockResolvedValueOnce({ pass: false, failed: [0], note: "" });

    const { regradeOpeningGate } = await import("./service");
    const r = await regradeOpeningGate(10);

    expect(r).toEqual({ ran: true, blocked: true });
    expect(state.chapter.openingGate?.status).toBe("blocked");
  });

  it("[review round 1 #2, AC-5] lịch sử: mở đầu viết lại ĐẠT luật kể chuyện nhưng có chi tiết KHÔNG ĐÚNG tư liệu → phục hồi mở đầu GỐC, BLOCKED (không lọt chi tiết bịa)", async () => {
    const dossier = { topic: "Quang Trung", sources: [], fetchedAt: new Date().toISOString() };
    state = { chapter: multiPassLifeChapter(openingDraft, { status: "pending", reason: null }, dossier), series: { ...lifeSeries(), genre: HISTORY_GENRE }, updates: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);
    generateText.mockResolvedValueOnce("mở đầu viết lại có chi tiết bịa không có trong hồ sơ");
    const factCheckBadIssue = { issues: [{ quote: "quote không có trong văn bản", verdict: "khong-co", note: "bịa", fix: "" }] };
    generateJson
      .mockResolvedValueOnce({ pass: false, failed: [0], note: "" }) // polishOpening review round 0 — trượt
      .mockResolvedValueOnce({ pass: true, failed: [], note: "" }) // polishOpening review round 1 (sau viết lại) — ĐẠT
      // factCheckScript soát riêng đoạn mở đầu mới — quote không định vị được trong văn bản → không tự áp được,
      // còn lỗi tới hết FACT_FIX_ROUNDS (2 vòng vá + 1 lượt đầu = 3 lượt gọi AI).
      .mockResolvedValueOnce(factCheckBadIssue)
      .mockResolvedValueOnce(factCheckBadIssue)
      .mockResolvedValueOnce(factCheckBadIssue)
      // Vòng Critic (applyCriticGate chạy sau, vì genre lịch sử): đạt ngay, không góp ý — không gọi reviseScript.
      .mockResolvedValueOnce({ score: 80, issues: [] });

    const { regradeOpeningGate } = await import("./service");
    const r = await regradeOpeningGate(10);

    expect(r.blocked).toBe(true);
    // Phục hồi ĐÚNG mở đầu gốc (trước khi viết lại) — không lưu câu chưa qua soát.
    expect(state.chapter.content).toBe(openingDraft);
    expect(state.chapter.openingGate).toEqual({ status: "blocked", reason: expect.stringContaining("chi tiết chưa đúng tư liệu") });
  });

  it("[review round 2, minor] lịch sử: mở đầu viết lại VẪN TRƯỢT luật kể chuyện → phục hồi mở đầu GỐC (đã qua soát sự thật) thay vì giữ bản 'ít lỗi nhất' CHƯA soát", async () => {
    const dossier = { topic: "Quang Trung", sources: [], fetchedAt: new Date().toISOString() };
    state = { chapter: multiPassLifeChapter(openingDraft, { status: "pending", reason: null }, dossier), series: { ...lifeSeries(), genre: HISTORY_GENRE }, updates: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);
    generateText.mockResolvedValueOnce("mở đầu viết lại 1 (ít lỗi hơn, chưa qua soát)").mockResolvedValueOnce("mở đầu viết lại 2 (nhiều lỗi hơn)");
    generateJson
      .mockResolvedValueOnce({ pass: false, failed: [0, 1, 2], note: "" }) // round 0 (bản gốc): 3 lỗi
      .mockResolvedValueOnce({ pass: false, failed: [1], note: "" }) // round 1 (sau viết lại 1): 1 lỗi — "ít lỗi nhất"
      .mockResolvedValueOnce({ pass: false, failed: [1, 2], note: "" }) // round 2 (sau viết lại 2): 2 lỗi — không thay best
      // applyCriticGate chạy sau (genre lịch sử): đạt ngay, không góp ý.
      .mockResolvedValueOnce({ score: 80, issues: [] });

    const { regradeOpeningGate } = await import("./service");
    const r = await regradeOpeningGate(10);

    expect(r.blocked).toBe(true);
    // KHÔNG lưu bản "ít lỗi nhất" (chưa qua soát sự thật) — phục hồi ĐÚNG mở đầu gốc đã qua factCheckChapter trước đó.
    expect(state.chapter.content).toBe(openingDraft);
    expect(state.chapter.openingGate?.status).toBe("blocked");
    // Không gọi factCheckScript cho bản "ít lỗi nhất" (chỉ 3 lượt review + 2 lượt viết lại + 1 lượt Critic = 4 generateJson).
    expect(generateJson).toHaveBeenCalledTimes(4);
  });
});

describe("writeChapterStep — Story Architect ở lượt start chuyện đời (AC-1, AC-4, AC-5, AC-6)", () => {
  let state: DbState;
  const generateText = vi.fn();
  const generateJson = vi.fn();
  const provider = { name: "fake", lastModel: "", generateText, generateJson };
  const originalVercel = process.env.VERCEL;
  const bible: LifeStoryBible = {
    characters: [],
    relationships: [],
    timeline: [],
    facts: ["SỰ-THẬT-HỒ-SƠ"],
    whoKnowsWhat: [],
    secrets: [],
    clues: [],
    twists: [],
    acts: [],
    sourceKey: lifeBibleSourceKey("Chương test", "dàn ý"),
  };
  const OLD_PLAN_LINE = "tự lên (trong đầu";

  beforeEach(() => {
    state = { chapter: multiPassLifeChapter(""), series: lifeSeries(), updates: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);
    generateText.mockReset().mockResolvedValue(openingDraft);
    generateJson.mockReset().mockResolvedValue({ pass: true, failed: [], note: "" });
    provider.lastModel = "";
    vi.mocked(textProvider).mockReset().mockReturnValue(provider as never);
    vi.mocked(ensureLifeStoryBible).mockReset().mockResolvedValue(null);
    delete process.env.VERCEL;
  });

  afterEach(() => {
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  });

  it("[AC-1] start: Architect chạy TRƯỚC lượt Writer; prompt Writer có hồ sơ, không còn dòng tự lên 5 hồi", async () => {
    const order: string[] = [];
    vi.mocked(ensureLifeStoryBible).mockImplementation(async () => {
      order.push("architect");
      return bible;
    });
    generateText.mockImplementation(async () => {
      order.push("writer");
      return openingDraft;
    });
    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");

    await writeChapterStep(10, "start", recorder);

    expect(order).toEqual(["architect", "writer"]);
    expect(ensureLifeStoryBible).toHaveBeenCalledWith(expect.objectContaining({ recorder, ctx: { chapterId: 10, seriesId: 1 } }));
    const writerRequest = generateText.mock.calls[0][0] as { prompt: string };
    expect(writerRequest.prompt).toContain("HỒ SƠ TRUYỆN");
    expect(writerRequest.prompt).toContain("SỰ-THẬT-HỒ-SƠ");
    expect(writerRequest.prompt).not.toContain(OLD_PLAN_LINE);
  });

  it("[AC-4] có hồ sơ hay không, `system` của Writer giống hệt nhau", async () => {
    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    await writeChapterStep(10, "start", recorder);
    const systemWithout = (generateText.mock.calls[0][0] as { system: string }).system;

    state.chapter = multiPassLifeChapter("");
    generateText.mockClear();
    vi.mocked(ensureLifeStoryBible).mockResolvedValue(bible);
    await writeChapterStep(10, "start", recorder);
    expect((generateText.mock.calls[0][0] as { system: string }).system).toBe(systemWithout);
  });

  it("[AC-5, AC-6] Architect không có hồ sơ (lỗi/Vercel) → Writer viết kiểu cũ, không ném lỗi", async () => {
    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");

    await expect(writeChapterStep(10, "start", recorder)).resolves.toMatchObject({ blocked: false });

    const writerRequest = generateText.mock.calls[0][0] as { prompt: string };
    expect(writerRequest.prompt).toContain(OLD_PLAN_LINE);
    expect(writerRequest.prompt).not.toContain("HỒ SƠ TRUYỆN");
  });

  it("[AC-4] continue: không gọi Architect, nhưng prompt vẫn mang hồ sơ đã lưu của chương", async () => {
    state.chapter = { ...multiPassLifeChapter(fullText), storyBible: bible };
    generateText.mockResolvedValue("Đoạn tiếp theo hoàn toàn mới, không trùng đoạn nào.");
    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");

    await writeChapterStep(10, "continue", recorder);

    expect(ensureLifeStoryBible).not.toHaveBeenCalled();
    const writerRequest = generateText.mock.calls[0][0] as { prompt: string };
    expect(writerRequest.prompt).toContain("HỒ SƠ TRUYỆN");
    expect(writerRequest.prompt).toContain("SỰ-THẬT-HỒ-SƠ");
  });

  it("không phải chuyện đời → không gọi Architect", async () => {
    state.series = { ...lifeSeries(), genre: "Tiên hiệp" };
    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");

    await writeChapterStep(10, "start", recorder);

    expect(ensureLifeStoryBible).not.toHaveBeenCalled();
  });
});

describe("writeChapterStep — lịch sử vẫn dùng Critic ngưỡng 75 với câu lý do cũ (AC-10, case 21)", () => {
  const generateText = vi.fn();
  const generateJson = vi.fn();
  const provider = { name: "fake", lastModel: "", generateText, generateJson };
  const originalVercel = process.env.VERCEL;

  beforeEach(() => {
    const dossier = { topic: "Quang Trung", sources: [], fetchedAt: new Date().toISOString() };
    const state: DbState = { chapter: multiPassLifeChapter(fullText, null, dossier), series: { ...lifeSeries(), genre: HISTORY_GENRE }, updates: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);
    generateText.mockReset().mockResolvedValue("tóm tắt giả");
    generateJson.mockReset();
    vi.mocked(textProvider).mockReset().mockReturnValue(provider as never);
    delete process.env.VERCEL;
  });

  afterEach(() => {
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  });

  it("Critic 74 sau 2 vòng sửa → blocked đúng câu lý do cũ; không có Script Doctor", async () => {
    const complaint = [{ para: 1, kind: "pacing", note: "chậm" }];
    generateJson
      .mockResolvedValueOnce({ issues: [] }) // soát sự thật
      .mockResolvedValueOnce({ score: 74, issues: complaint })
      .mockResolvedValueOnce({ paragraphs: [{ para: 1, text: "Đoạn 1 sửa lần 1." }] })
      .mockResolvedValueOnce({ score: 74, issues: complaint })
      .mockResolvedValueOnce({ paragraphs: [{ para: 1, text: "Đoạn 1 sửa lần 2." }] })
      .mockResolvedValueOnce({ issues: [] }) // soát lại đoạn Script Editor sửa (vòng 1)
      .mockResolvedValueOnce({ issues: [] }); // soát lại đoạn Script Editor sửa (vòng 2)
    const { recorder, jobs } = fakeRecorder();
    const { writeChapterStep } = await import("./service");

    const r = await writeChapterStep(10, "finish", recorder);

    expect(r.blocked).toBe(true);
    expect(r.warning).toBe("Critic chấm 74/100 (dưới 75) sau 2 vòng sửa");
    expect(jobs.filter((j) => j.role === "critic")).toHaveLength(2);
  });
});
