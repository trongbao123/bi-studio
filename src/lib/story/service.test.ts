import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { db } from "@/db";
import { chapters, series, type Chapter, type Series } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { HISTORY_GENRE } from "@/lib/story/history";
import type { CrewJobCtx, CrewRecorder } from "../../../pipeline/crew";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import * as ownerFeedback from "./owner-feedback";
import { ensureLifeStoryBible } from "./life-architect";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { attachLifeTeaser } from "./life-teaser-step";
import { assembleLifeTeaser, stripLifeMarkers } from "./life-teaser";
import { LIFE_DOCTOR_RUBRIC } from "./life-doctor";
import { lifeBibleSourceKey, type LifeStoryBible } from "./life-bible";

// `writeChapterStep` gọi `db()` nhiều kiểu truy vấn khác nhau (getChapter, getSeries, update) — giả `@/db`
// bằng 1 object chain tối giản, phân biệt theo bảng (`.from(table)`).
vi.mock("@/db", () => ({ db: vi.fn() }));
vi.mock("@/db/transaction", () => ({ withReservedTransaction: async (work: (connection: ReturnType<typeof db>) => Promise<unknown>) => work(db()) }));
vi.mock("@/lib/ai", () => ({ textProvider: vi.fn() }));
vi.mock("@/lib/notify", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/notify")>()), notify: vi.fn(async () => true) }));
vi.mock("./life-architect", () => ({ ensureLifeStoryBible: vi.fn(async () => null) }));
vi.mock("./life-target", () => ({ sizedLifeStory: ({ story }: { story: { genre: string } }) => Promise.resolve(story.genre === "Chuyện đời" ? { ...story, targetWords: 17000 } : story) }));
vi.mock("./life-teaser-step", () => ({ attachLifeTeaser: vi.fn(async ({ content }: { content: string }) => ({ content, warning: null })) }));
vi.mock("./life-audience-data", () => ({ loadLifeAudience: vi.fn(async () => "") }));

/** Lexicon riêng cho test chuyện đời (mục ngắn/bịa, không phải lexicon thật): biến cố mở đầu và vai vế. */
const TEST_LIFE_LEXICON = {
  "life.teaser_conflict_terms": { list: ["quát", "tát", "đuổi"] },
  "life.teaser_turn_terms": { list: ["bỗng", "reo"] },
  "life.role_compound": { list: ["mẹ chồng", "con dâu"] },
  "life.role_single": { list: ["vợ", "chồng", "mẹ", "con"] },
  "life.role_non_pairs": { list: ["con đường"] },
  "life.role_synonyms": { list: ["má=mẹ"] },
  "life.role_short_forms": { list: ["mẹ chồng=mẹ", "con dâu=con"] },
};

/** Cài kho prompt fixture kèm lexicon test trước mỗi ca, trả về fixture thuần sau mỗi ca. */
function useTestLifeLexicon(): void {
  beforeEach(() => installPromptPack({ ...buildFixturePack(), ...TEST_LIFE_LEXICON }));
  afterEach(() => installPromptPack(buildFixturePack()));
}

type DbState = { chapter: Chapter; series: Series; updates: Record<string, unknown>[]; inserted?: Record<string, unknown>[]; limitedRows?: unknown[] };

function rowsFor(state: DbState, table: unknown): unknown[] {
  if (table === chapters) return [state.chapter];
  if (table === series) return [state.series];
  return [];
}

/** Chain truy vấn giả — `await db().select(...).from(...).where(...).orderBy(...).limit(...)` resolve đúng rows theo bảng. */
function fakeDb(state: DbState) {
  return {
    execute: async () => [],
    select: () => ({
      from: (table: unknown) => {
        let rows = rowsFor(state, table);
        const chain: PromiseLike<unknown[]> & Record<string, unknown> = {
          where: () => chain,
          orderBy: () => chain,
          limit: () => {
            rows = state.limitedRows ?? rows;
            return chain;
          },
          then: (resolve: (v: unknown[]) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(rows).then(resolve, reject),
        } as never;
        return chain;
      },
    }),
    insert: () => ({
      values: async (rows: Record<string, unknown>[]) => {
        state.inserted = rows;
      },
    }),
    update: () => ({
      set: (patch: Record<string, unknown>) => {
        state.updates.push(patch);
        Object.assign(state.chapter, patch);
        return { where: () => ({ returning: async () => [state.chapter] }) };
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
    openingStyle: null,
    storyBible: null,
    elderProfile: null,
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
  return { breakdown, weakestAct: { act: 4, startPara: 1, endPara: 1 }, findings: [{ location: "toàn truyện", problem: `tổng ${total}`, severity: "major", fix: "sửa" }], disqualifiers: [], bibleConflicts: [], issues };
}

/** Tác giả sửa hồi không đổi đoạn nào → vòng chấm lùi về viết lại hồi yếu nhất. */
const NO_ACT_EDITS = { paragraphs: [] };

/** Số hồi được sửa mỗi vòng trong fixture 3 đoạn: hồi của nhận xét không vị trí (hồi yếu nhất) và hồi chứa góp ý lint ở đoạn cuối. */
const ACT_REVISION_CALLS_PER_ROUND = 2;

/** Đưa vào `mockResolvedValueOnce` đủ lượt "sửa hồi không đổi chữ" cho một vòng sửa. */
function queueNoActEdits(mock: { mockResolvedValueOnce: (value: unknown) => unknown }): void {
  for (let i = 0; i < ACT_REVISION_CALLS_PER_ROUND; i++) mock.mockResolvedValueOnce(NO_ACT_EDITS);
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

  it("Doctor passes without editing an already graded draft", async () => {
    generateJson.mockResolvedValueOnce(doctorVerdict(95));
    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const result = await writeChapterStep(10, "finish", recorder);
    expect(state.chapter.content).toBe(fullText);
    expect(state.chapter.status).toBe("draft");
    expect(result.openingGate).toBeNull();
    expect(generateJson).toHaveBeenCalledTimes(1);
  });

  it("72 → 96: Writer rewrites the weakest act and Doctor reads the complete revised script", async () => {
    generateJson.mockResolvedValueOnce(doctorVerdict(72));
    queueNoActEdits(generateJson);
    generateJson.mockResolvedValueOnce(doctorVerdict(96));
    generateText.mockResolvedValueOnce("Hồi hai đã sửa.").mockResolvedValueOnce("tóm tắt mới");
    const { writeChapterStep } = await import("./service");
    const result = await writeChapterStep(10, "finish", fakeRecorder().recorder);
    expect(result.openingGate).toBeNull();
    expect(state.chapter.content).toBe("Đoạn 0 kể chuyện đời.\n\nHồi hai đã sửa.\n\nĐoạn 2 kể chuyện đời.");
    expect(generateText.mock.calls[0][0]).toMatchObject({ job: "script-doctor" });
    expect(generateText.mock.calls[1][0]).toMatchObject({ job: "summary" });
    expect(generateJson.mock.calls[1 + ACT_REVISION_CALLS_PER_ROUND][0].prompt).toContain("Hồi hai đã sửa.");
  });

  it("72 → 75 → 76 → 74: saves the best draft and blocks owner auto approval", async () => {
    generateJson.mockResolvedValueOnce(doctorVerdict(72));
    queueNoActEdits(generateJson);
    generateJson.mockResolvedValueOnce(doctorVerdict(75));
    queueNoActEdits(generateJson);
    generateJson.mockResolvedValueOnce(doctorVerdict(76));
    queueNoActEdits(generateJson);
    generateJson.mockResolvedValueOnce(doctorVerdict(74));
    generateText.mockResolvedValueOnce("Bản 75 kể chuyện đời.").mockResolvedValueOnce("Bản 76 kể chuyện đời.").mockResolvedValueOnce("Bản 74 kể chuyện đời.").mockResolvedValueOnce("tóm tắt");
    const { writeChapterStep, hasUnresolvedOpeningGate } = await import("./service");
    const result = await writeChapterStep(10, "finish", fakeRecorder().recorder);
    expect(result.blocked).toBe(true);
    expect(result.warning).toContain("76/100");
    expect(state.chapter.content).toContain("Bản 76 kể chuyện đời.");
    expect(state.chapter.status).toBe("draft");
    expect(hasUnresolvedOpeningGate([result])).toBe(true);
    expect(generateText.mock.calls.filter(call => call[0].job === "script-doctor")).toHaveLength(3);
  });

  it("summary quota preserves the best graded draft and verdict", async () => {
    generateJson.mockResolvedValueOnce(doctorVerdict(72));
    queueNoActEdits(generateJson);
    generateJson.mockResolvedValueOnce(doctorVerdict(96));
    generateText.mockResolvedValueOnce("Bản 96.").mockRejectedValueOnce(new QuotaExhaustedError("summary quota"));
    const { writeChapterStep } = await import("./service");
    const result = await writeChapterStep(10, "finish", fakeRecorder().recorder);
    expect(result.openingGate).toBeNull();
    expect(state.chapter.content).toContain("Bản 96.");
    expect(state.chapter.status).toBe("draft");
    expect(state.chapter.summary).toBe("");
  });

  it("quota on regrade discards the ungraded rewrite and holds for owner review", async () => {
    generateJson.mockResolvedValueOnce(doctorVerdict(72));
    queueNoActEdits(generateJson);
    generateJson.mockRejectedValueOnce(new QuotaExhaustedError("quota"));
    generateText.mockResolvedValueOnce("Chưa chấm.");
    const { writeChapterStep } = await import("./service");
    const result = await writeChapterStep(10, "finish", fakeRecorder().recorder);
    expect(result.openingGate).toEqual({ status: "blocked", reason: expect.stringContaining("72/100") });
    expect(state.chapter.content).toBe(fullText);
    expect(state.chapter.status).toBe("draft");
    expect(generateText.mock.calls.filter(call => call[0].job === "script-doctor")).toHaveLength(1);
  });

  it("Doctor receives an original current story bible", async () => {
    generateJson.mockResolvedValue(doctorVerdict(90));
    const bible: LifeStoryBible = { characters: [], relationships: [], timeline: [], facts: ["SỰ-THẬT-HỒ-SƠ"], whoKnowsWhat: [], secrets: [], clues: [], twists: [], acts: [], sourceKey: lifeBibleSourceKey("Chương test", "dàn ý") };
    state.chapter = { ...state.chapter, storyBible: bible };
    const { writeChapterStep } = await import("./service");
    await writeChapterStep(10, "finish", fakeRecorder().recorder);
    expect(generateJson.mock.calls[0][0].prompt).toContain("SỰ-THẬT-HỒ-SƠ");
  });

  it("Doctor infrastructure errors keep the original draft and block approval", async () => {
    generateJson.mockRejectedValueOnce(new Error("JSON lỗi"));
    const { recorder, jobs } = fakeRecorder();
    const { writeChapterStep } = await import("./service");
    const result = await writeChapterStep(10, "finish", recorder);
    expect(state.chapter.content).toBe(fullText);
    expect(result.blocked).toBe(true);
    expect(result.warning).toContain("JSON lỗi");
    expect(jobs[0].fail).toHaveBeenCalledTimes(1);
    expect(generateJson).toHaveBeenCalledTimes(1);
  });

});

/** Đoạn 320 từ (≥ OPENING_WORDS mặc định 300) làm "mở đầu" hợp lệ cho cổng mở đầu (không rơi vào nhánh "mở đầu quá dài, không cắt được"). */
/** Mở đầu có biến cố ngay đầu để qua lint C2 (LIFE-OPENING-PROMISE) — các test cổng tập trung vào luật AI chấm. */
const openingDraft = `Bỗng có tiếng quát vang lên. ${Array(320).fill("từ").join(" ")}\n\nthân chương`;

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

  it("[AC-16] chuyện đời pending: Doctor dưới 80 giữ cổng chờ duyệt", async () => {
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

    expect(r).toEqual({ ran: true, blocked: true });
    expect(state.chapter.openingGate?.status).toBe("blocked");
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
  const OLD_PLAN_LINE = "[life.self_plan_line]";
  const BIBLE_BLOCK = "[life.bible_block]";
  useTestLifeLexicon();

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

  it("AC-2 Writer keeps the exact accepted note above other guidance through the continuation", async () => {
    const { writeChapterStep } = await import("./service");
    const { recorder } = fakeRecorder();
    const body = "Để nhân vật tự quyết định ở đoạn kết.";
    await ownerFeedback.ownerRewriteInstruction.run({ chapterId: 10, body }, async () => {
      await writeChapterStep(10, "start", recorder);
      await writeChapterStep(10, "continue", recorder);
    });
    for (const [request] of generateText.mock.calls) {
      expect(request.system).toMatch(/Chỉ dẫn ưu tiên cao nhất của chủ kênh/);
      expect(request.system.endsWith(body)).toBe(true);
      expect(request.system).not.toContain("Chủ kênh đã góp ý gần đây");
    }
  });

  it("AC-3 Writer receives the current life series' learning when drafting a new story", async () => {
    const recent = vi.spyOn(ownerFeedback, "ownerLearningForSeries").mockResolvedValue("Giữ cảnh bên hiên.");
    try {
      const { writeChapterStep } = await import("./service");
      await writeChapterStep(10, "start", fakeRecorder().recorder);
      expect(recent).toHaveBeenCalledWith(state.series.id);
      expect(generateText.mock.calls[0][0].system).toContain("Chủ kênh đã góp ý gần đây\nGiữ cảnh bên hiên.");
    } finally {
      recent.mockRestore();
    }
  });

  it("[AC-1] start: Architect chạy TRƯỚC lượt Writer; prompt Writer có hồ sơ, không còn dòng tự lên 5 hồi", async () => {
    const order: string[] = [];
    vi.mocked(ensureLifeStoryBible).mockImplementation(async () => {
      order.push("architect");
      state.chapter.storyBible = bible;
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
    expect(writerRequest.prompt).toContain(BIBLE_BLOCK);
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
    vi.mocked(ensureLifeStoryBible).mockImplementation(async () => {
      state.chapter.storyBible = bible;
      return bible;
    });
    await writeChapterStep(10, "start", recorder);
    expect((generateText.mock.calls[0][0] as { system: string }).system).toBe(systemWithout);
  });

  it("[AC-5, AC-6] Architect không có hồ sơ (lỗi/Vercel) → Writer viết kiểu cũ, không ném lỗi", async () => {
    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");

    await expect(writeChapterStep(10, "start", recorder)).resolves.toMatchObject({ blocked: false });

    const writerRequest = generateText.mock.calls[0][0] as { prompt: string };
    expect(writerRequest.prompt).toContain(OLD_PLAN_LINE);
    expect(writerRequest.prompt).not.toContain(BIBLE_BLOCK);
  });

  it("[AC-4] continue: không gọi Architect, nhưng prompt vẫn mang hồ sơ đã lưu của chương", async () => {
    state.chapter = { ...multiPassLifeChapter(fullText), storyBible: bible };
    generateText.mockResolvedValue("Đoạn tiếp theo hoàn toàn mới, không trùng đoạn nào.");
    const { recorder } = fakeRecorder();
    const { writeChapterStep } = await import("./service");

    await writeChapterStep(10, "continue", recorder);

    expect(ensureLifeStoryBible).not.toHaveBeenCalled();
    const writerRequest = generateText.mock.calls[0][0] as { prompt: string };
    expect(writerRequest.prompt).toContain(BIBLE_BLOCK);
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

describe("job AI của service (AI-ROLE-ROUTING)", () => {
  let state: DbState;
  const generateText = vi.fn();
  const generateJson = vi.fn();
  const provider = { name: "fake", lastModel: "", generateText, generateJson };
  const originalVercel = process.env.VERCEL;

  beforeEach(() => {
    state = { chapter: multiPassLifeChapter(""), series: { ...lifeSeries(), genre: "Tiên hiệp" }, updates: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);
    generateText.mockReset();
    generateJson.mockReset();
    vi.mocked(textProvider).mockReset().mockReturnValue(provider as never);
    process.env.VERCEL = "1";
  });

  afterEach(() => {
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  });

  it("draftBible gọi job story-bible", async () => {
    generateJson.mockResolvedValueOnce({});
    const { draftBible } = await import("./service");
    await draftBible("ý tưởng", "Tiên hiệp");
    expect(generateJson.mock.calls[0][0]).toMatchObject({ job: "story-bible" });
  });

  it("planChapters gọi job outline", async () => {
    generateJson.mockResolvedValueOnce({ chapters: [] });
    const { planChapters } = await import("./service");
    await planChapters(1, 1);
    expect(generateJson.mock.calls[0][0]).toMatchObject({ job: "outline" });
  });

  it("lượt viết chương gọi job writer", async () => {
    generateText.mockResolvedValueOnce("Thân chương mới.");
    const { writeChapterStep } = await import("./service");
    await writeChapterStep(10, "start", fakeRecorder().recorder).catch(() => undefined);
    expect(generateText.mock.calls[0][0]).toMatchObject({ job: "writer" });
  });
});

describe("planChapters chuyện đời — lời hứa khoá (LIFE-OPENING-PROMISE AC-1)", () => {
  let state: DbState;
  const generateJson = vi.fn();
  const provider = { name: "fake", lastModel: "", generateText: vi.fn(), generateJson };
  const title = "Vợ Chồng Sống Chung 20 Năm, Đêm Ấy Chị Đọc Tin Nhắn Trong Điện Thoại Chồng";
  useTestLifeLexicon();
  const outlineWith = (thumb: string) => `Người kể: người vợ\nLời hứa: Chị đọc tin nhắn trong điện thoại chồng.\n${thumb}\n- biến cố mở đầu`;

  beforeEach(() => {
    state = { chapter: multiPassLifeChapter(""), series: lifeSeries(), updates: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);
    generateJson.mockReset();
    vi.mocked(textProvider).mockReset().mockReturnValue(provider as never);
  });

  it("chữ thumbnail đúng vai → lưu nguyên dàn ý có 2 dòng", async () => {
    const outline = outlineWith("Chữ thumbnail: VỢ CŨ TRỞ VỀ");
    generateJson.mockResolvedValueOnce({ chapters: [{ title, outline }] });
    const { planChapters } = await import("./service");
    expect(await planChapters(1, 1)).toBe(1);
    expect(state.inserted?.[0].outline).toBe(outline);
  });

  it("chữ thumbnail sai vai (MẸ ÉP TÁI HỢP) → cảnh báo, bỏ dòng chữ, vẫn lưu dàn ý", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    generateJson.mockResolvedValueOnce({ chapters: [{ title, outline: outlineWith("Chữ thumbnail: MẸ ÉP TÁI HỢP") }] });
    const { planChapters } = await import("./service");
    expect(await planChapters(1, 1)).toBe(1);
    const saved = String(state.inserted?.[0].outline);
    expect(saved).toContain("Lời hứa: Chị đọc tin nhắn");
    expect(saved).not.toContain("Chữ thumbnail");
    expect(warn.mock.calls.flat().join(" ")).toContain("MẸ ÉP TÁI HỢP");
    warn.mockRestore();
  });
});

const TEASER =
  "“Cút ra khỏi nhà tôi ngay!” Mẹ chồng tôi quát lên, ném chiếc va li của tôi xuống sân. Cả xóm đứng nhìn, còn chồng tôi thì cúi mặt, không nói nổi một lời bênh vợ. Tôi đứng giữa trời nắng gắt, tay run bần bật, nhìn cánh cổng sắt khép lại sau lưng.";
const BRIDGE = "Nhưng để hiểu vì sao tôi phải đứng ngoài cổng hôm ấy, phải kể lại từ cái đêm tôi về làm dâu nhà này.";
const storyBody = ["Bỗng có tiếng gõ cửa dồn dập vang lên giữa đêm khuya.", ...Array.from({ length: 12 }, (_, i) => `Đoạn đầu số ${i} kể thêm một chi tiết về căn nhà cũ.`), TEASER, "Đoạn cuối kể nốt chuyện nhà."].join("\n\n");
const LIFE_OUTLINE = "Người kể: con dâu, xưng tôi\nLời hứa: Mẹ chồng ném va li con dâu ra sân giữa trưa nắng.";

describe("lượt finish chuyện đời — bước teaser sau Critic (LIFE-OPENING-PROMISE AC-4, AC-5)", () => {
  let state: DbState;
  useTestLifeLexicon();
  const generateText = vi.fn();
  const generateJson = vi.fn();
  const provider = { name: "fake", lastModel: "", generateText, generateJson };
  const originalVercel = process.env.VERCEL;

  beforeEach(() => {
    state = { chapter: { ...multiPassLifeChapter(storyBody), title: "Mẹ Chồng Đuổi Con Dâu Ra Khỏi Nhà", outline: LIFE_OUTLINE }, series: lifeSeries(), updates: [], limitedRows: [] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);
    generateText.mockReset().mockResolvedValue("tóm tắt giả");
    generateJson.mockReset().mockResolvedValue(doctorVerdict(95));
    provider.lastModel = "";
    vi.mocked(textProvider).mockReset().mockReturnValue(provider as never);
    vi.mocked(attachLifeTeaser).mockReset().mockImplementation(async ({ content }) => ({ content, warning: null }));
    delete process.env.VERCEL;
  });

  afterEach(() => {
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  });

  it("[AC-4] finish gọi attachLifeTeaser SAU Critic với lời hứa + ngôi kể của dàn ý, lưu content có teaser, cổng null", async () => {
    const order: string[] = [];
    generateJson.mockImplementation(async () => {
      order.push("doctor");
      return doctorVerdict(95);
    });
    vi.mocked(attachLifeTeaser).mockImplementation(async ({ content }) => {
      order.push("teaser");
      return { content: assembleLifeTeaser(TEASER, BRIDGE, content), warning: null, openingStyle: OpeningStyle.MID_SCENE };
    });
    const { writeChapterStep } = await import("./service");

    const result = await writeChapterStep(10, "finish", fakeRecorder().recorder);

    expect(order).toEqual(["doctor", "teaser"]);
    expect(state.updates).toContainEqual(expect.objectContaining({ content: state.chapter.content, openingStyle: "MID_SCENE" }));
    expect(vi.mocked(attachLifeTeaser).mock.calls[0][0]).toMatchObject({ narratorFirstPerson: true, promise: { title: "Mẹ Chồng Đuổi Con Dâu Ra Khỏi Nhà", scene: expect.stringContaining("ném va li") } });
    expect(stripLifeMarkers(state.chapter.content).startsWith(TEASER)).toBe(true);
    expect(result.openingGate).toBeNull();
    expect(state.chapter.status).toBe("draft");
  });

  it("[AC-4] teaser trượt → openingGate blocked với lý do 'Teaser: …', nội dung là thân không teaser", async () => {
    vi.mocked(attachLifeTeaser).mockImplementation(async ({ content }) => ({ content, warning: "Teaser: Câu nối thiếu mốc thời gian" }));
    const { writeChapterStep, hasUnresolvedOpeningGate } = await import("./service");

    const result = await writeChapterStep(10, "finish", fakeRecorder().recorder);

    expect(result.blocked).toBe(true);
    expect(result.openingGate).toEqual({ status: "blocked", reason: "Teaser: Câu nối thiếu mốc thời gian" });
    expect(result.warning).toBe("Teaser: Câu nối thiếu mốc thời gian");
    expect(hasUnresolvedOpeningGate([result])).toBe(true);
    expect(state.chapter.content).toBe(storyBody);
  });

  it("hết quota giữa bước teaser → chương 'draft' + pending (sweep chấm bù), không ném", async () => {
    vi.mocked(attachLifeTeaser).mockRejectedValue(new QuotaExhaustedError("quota"));
    const { writeChapterStep } = await import("./service");

    const result = await writeChapterStep(10, "finish", fakeRecorder().recorder);

    expect(result.openingGate).toEqual({ status: "pending", reason: null });
    expect(state.chapter.status).toBe("draft");
    expect(state.chapter.content).toBe(storyBody);
  });

  it("trên Vercel không chạy bước teaser (pending)", async () => {
    process.env.VERCEL = "1";
    const { writeChapterStep } = await import("./service");

    const result = await writeChapterStep(10, "finish", fakeRecorder().recorder);

    expect(attachLifeTeaser).not.toHaveBeenCalled();
    expect(result.openingGate).toEqual({ status: "pending", reason: null });
  });

  it("kênh tu tiên không chạy bước teaser", async () => {
    state.series = { ...lifeSeries(), genre: "Tiên hiệp" };
    const { writeChapterStep } = await import("./service");

    await writeChapterStep(10, "finish", fakeRecorder().recorder);

    expect(attachLifeTeaser).not.toHaveBeenCalled();
  });

  it("[AC-5] regradeOpeningGate: biên tập mở đầu và Script Doctor chỉ đọc THÂN, content ra vẫn mở bằng teaser cũ", async () => {
    const withTeaser = assembleLifeTeaser(TEASER, BRIDGE, storyBody);
    state.chapter = { ...state.chapter, content: withTeaser, openingStyle: OpeningStyle.CLOCK, openingGate: { status: "pending", reason: null } };
    vi.mocked(attachLifeTeaser).mockImplementation(async ({ content }) => ({ content, warning: null, openingStyle: OpeningStyle.CLOCK }));
    generateJson.mockImplementation(async (request: { job: string }) => (request.job === "opening-grader" ? { pass: true, failed: [], note: "" } : doctorVerdict(95)));
    const { regradeOpeningGate } = await import("./service");

    const result = await regradeOpeningGate(10, fakeRecorder().recorder);

    expect(result).toEqual({ ran: true, blocked: false });
    const sentToAi = generateJson.mock.calls.map((call) => (call[0] as { prompt: string }).prompt).filter((prompt) => prompt.includes("Đoạn đầu số 3"));
    expect(sentToAi.length).toBeGreaterThan(0);
    expect(sentToAi.some((prompt) => prompt.includes(`${BRIDGE}\n\nBỗng có tiếng gõ cửa`))).toBe(false);
    expect(stripLifeMarkers(state.chapter.content).startsWith(TEASER)).toBe(true);
    expect(vi.mocked(attachLifeTeaser).mock.calls[0][0]).toMatchObject({ content: withTeaser, openingStyle: OpeningStyle.CLOCK });
    expect(state.updates.at(-1)).toMatchObject({ content: withTeaser, openingStyle: OpeningStyle.CLOCK });
  });

  it("[F4] biên tập mở đầu chuyện đời không nhận tiêu đề video (tránh kéo cảnh tiêu đề/cao trào lên đầu thân, lặp teaser)", async () => {
    state.chapter = { ...state.chapter, content: storyBody, openingGate: { status: "pending", reason: null } };
    generateJson.mockImplementation(async (request: { job: string }) => (request.job === "opening-grader" ? { pass: true, failed: [], note: "" } : doctorVerdict(95)));
    const { regradeOpeningGate } = await import("./service");

    await regradeOpeningGate(10, fakeRecorder().recorder);

    const graderPrompts = generateJson.mock.calls.filter((call) => (call[0] as { job: string }).job === "opening-grader").map((call) => (call[0] as { prompt: string }).prompt);
    expect(graderPrompts.length).toBeGreaterThan(0);
    for (const prompt of graderPrompts) {
      expect(prompt).not.toContain("Tiêu đề video");
      expect(prompt).not.toContain("Mẹ Chồng Đuổi Con Dâu Ra Khỏi Nhà");
    }
  });

  it("[AC-5] repolishLifeOpening không viết đè teaser: opening-grader chỉ thấy thân, teaser + câu nối còn nguyên khi lưu", async () => {
    const withTeaser = assembleLifeTeaser(TEASER, BRIDGE, storyBody);
    state.chapter = { ...state.chapter, content: withTeaser };
    generateJson.mockResolvedValueOnce({ pass: false, failed: [0], note: "" }).mockResolvedValue({ pass: true, failed: [], note: "" });
    generateText.mockResolvedValue("Bỗng tiếng chuông reo giữa bữa cơm, bà hàng xóm quát lên.");
    const { repolishLifeOpening } = await import("./service");

    const result = await repolishLifeOpening(10);

    expect(result.changed).toBe(true);
    const graderPrompt = (generateJson.mock.calls[0][0] as { prompt: string }).prompt;
    expect(graderPrompt).toContain("Bỗng có tiếng gõ cửa");
    expect(graderPrompt).not.toContain(BRIDGE);
    expect(stripLifeMarkers(state.chapter.content).startsWith(`${TEASER}\n\n${BRIDGE}\n\n`)).toBe(true);
    expect(state.chapter.content).toContain("Bỗng tiếng chuông reo giữa bữa cơm");
  });
});

describe("loadLifeAvoid — AC-9 câu mở đầu lấy từ thân, bỏ teaser", () => {
  it("truyện cũ có teaser (nạp cắt 30.000 ký tự đầu, teaser không còn trong thân đã nạp) → opening là câu đầu của thân", async () => {
    const withTeaser = assembleLifeTeaser(TEASER, BRIDGE, "Đêm đầu tiên về nhà chồng, tôi thức trắng. Trời mưa rả rích trên mái tôn.\n\nSáng ra mẹ chồng gọi tôi dậy từ rất sớm.");
    const state: DbState = { chapter: multiPassLifeChapter(withTeaser), series: lifeSeries(), updates: [], limitedRows: [{ title: "Cũ", content: withTeaser, tail: "Kết." }] };
    vi.mocked(db).mockImplementation(() => fakeDb(state) as never);
    const { loadLifeAvoid } = await import("./service");

    const avoid = await loadLifeAvoid(1, 99);

    expect(avoid.stories[0].opening).toBe("Đêm đầu tiên về nhà chồng, tôi thức trắng. Trời mưa rả rích trên mái tôn.");
  });
});
