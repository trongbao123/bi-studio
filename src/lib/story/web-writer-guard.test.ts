import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import { WebWriteConflictError } from "./web-write-conflict-error";
import { claimNextWebWrite, submitWebPart, withOwnerGuidance } from "./web-writer";
import { WEB_WRITE_OWNER_GUIDANCE_TITLE } from "./constants/web-writer.constant";

/** Môi trường chọn web làm nguồn viết chuyện đời. */
const WEB_SOURCE_ENV = { LIFE_WRITER_SOURCE: "web" };

const mocks = vi.hoisted(() => ({
  db: vi.fn(),
  hasHold: vi.fn(),
  chapterPrompt: vi.fn(),
  loadLifeAvoid: vi.fn(),
  previousChapters: vi.fn(),
  ownerLearning: vi.fn(),
  lessonsFor: vi.fn(),
  record: vi.fn(),
}));

vi.mock("@/db", () => ({ db: mocks.db }));
vi.mock("./life-elder-hold", () => ({ hasLifeElderRewriteHold: mocks.hasHold }));
vi.mock("./service", () => ({ loadLifeAvoid: mocks.loadLifeAvoid, previousChapters: mocks.previousChapters }));
vi.mock("./owner-feedback", () => ({ ownerLearningForSeries: mocks.ownerLearning }));
vi.mock("@/lib/crew/lessons", () => ({ lessonsFor: mocks.lessonsFor, withCrewLessons: ({ text, lessons }: { text: string; lessons: string }) => `${text}\n${lessons}`.trim() }));
vi.mock("./web-writer-log", () => ({ recordWebWriteEvent: mocks.record }));
vi.mock("./videos", () => ({ queueVideo: vi.fn() }));
vi.mock("./chapter-edits", () => ({ saveOwnerChapterDraft: vi.fn() }));
vi.mock("./prompts", async (importOriginal) => ({ ...(await importOriginal<typeof import("./prompts")>()), chapterPrompt: mocks.chapterPrompt }));

/** Chuỗi gọi drizzle giả: mỗi lần `await` cuối chuỗi trả kết quả kế tiếp trong hàng đợi. */
function queuedDb(...results: unknown[]) {
  const pending = [...results];
  const chain: unknown = new Proxy(() => undefined, {
    get: (_target, prop) => (prop === "then" ? (resolve: (value: unknown) => void) => resolve(pending.shift()) : () => chain),
  });

  return chain;
}

const lifeSeries = { id: 3, genre: "Chuyện đời", channel: "chuyen-doi" } as unknown as Series;

function outlineChapter(id: number): Chapter {
  return { id, seriesId: 3, number: id, title: `Chương ${id}`, outline: "dàn ý", status: "outline", content: "" } as unknown as Chapter;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.chapterPrompt.mockReturnValue({ system: "SYSTEM", prompt: "PROMPT" });
  mocks.loadLifeAvoid.mockResolvedValue({ objects: [], stories: [] });
  mocks.previousChapters.mockResolvedValue([]);
  mocks.ownerLearning.mockResolvedValue("");
  mocks.lessonsFor.mockResolvedValue("");
  mocks.hasHold.mockResolvedValue(false);
});

describe("AC-7 chương bị khoá viết lại tuổi già không được viết bằng web", () => {
  it("claimNextWebWrite bỏ qua chương bị khoá và giao chương kế", async () => {
    mocks.db.mockReturnValue(queuedDb([{ chapter: outlineChapter(1), series: lifeSeries }, { chapter: outlineChapter(2), series: lifeSeries }], [{ key: "lease" }]));
    mocks.hasHold.mockImplementation(async (chapterId: number) => chapterId === 1);

    const job = await claimNextWebWrite(WEB_SOURCE_ENV);

    expect(job?.chapterId).toBe(2);
    expect(mocks.hasHold).toHaveBeenCalledWith(1);
  });

  it("mọi chương đều bị khoá thì không giao gì", async () => {
    mocks.db.mockReturnValue(queuedDb([{ chapter: outlineChapter(1), series: lifeSeries }]));
    mocks.hasHold.mockResolvedValue(true);

    expect(await claimNextWebWrite(WEB_SOURCE_ENV)).toBeNull();
  });

  it("submitWebPart từ chối hồi gửi vào chương đang bị khoá bằng lỗi xung đột", async () => {
    mocks.db.mockReturnValue(queuedDb([outlineChapter(5)]));
    mocks.hasHold.mockResolvedValue(true);

    await expect(submitWebPart({ chapterId: 5, part: 1, answer: "{}" })).rejects.toBeInstanceOf(WebWriteConflictError);
  });

  it("submitWebPart từ chối hồi gửi vào chương không còn ở trạng thái chờ viết (đã có truyện từ nơi khác)", async () => {
    const written = { ...outlineChapter(6), status: "draft" } as Chapter;
    mocks.db.mockReturnValue(queuedDb([written]));

    await expect(submitWebPart({ chapterId: 6, part: 1, answer: "{}" })).rejects.toBeInstanceOf(WebWriteConflictError);
  });
});

describe("AC-8 prompt hồi đầu đi cùng đường viết như AI máy", () => {
  it("system prompt hiện hành, bài học đội phim và góp ý gần đây của chủ kênh đều có trong prompt giao cho web", async () => {
    mocks.db.mockReturnValue(queuedDb([{ chapter: outlineChapter(2), series: lifeSeries }], [{ key: "lease" }]));
    mocks.ownerLearning.mockResolvedValue("Đừng mở bằng tuổi.");
    mocks.lessonsFor.mockResolvedValue("BÀI HỌC");

    const job = await claimNextWebWrite(WEB_SOURCE_ENV);

    expect(job?.prompt).toContain("SYSTEM");
    expect(job?.prompt).toContain("BÀI HỌC");
    expect(job?.prompt).toContain(`${WEB_WRITE_OWNER_GUIDANCE_TITLE}\nĐừng mở bằng tuổi.`);
    expect(job?.prompt).toContain("PROMPT");
    expect(mocks.lessonsFor).toHaveBeenCalledWith({ role: "writer", channel: "chuyen-doi" });
  });

  it("withOwnerGuidance giữ nguyên system khi chủ kênh chưa góp ý", () => {
    expect(withOwnerGuidance({ system: "S", guidance: "" })).toBe("S");
    expect(withOwnerGuidance({ system: "S", guidance: "G" })).toBe(`S\n\n${WEB_WRITE_OWNER_GUIDANCE_TITLE}\nG`);
  });
});

describe("WEB-EXT-ONE-R2 gửi trùng một hồi không cộng thêm hồi", () => {
  it("hồi 2 đã nhận rồi (bản nháp ghi hồi cuối 2) thì trả lại prompt cũ, không ghi nháp, không ghi event", async () => {
    const saved = { content: "đã gom", parts: 2, finalRequested: true, lastPart: 2, nextPrompt: "PROMPT-CŨ" };
    mocks.db.mockReturnValue(queuedDb([outlineChapter(5)], [{ value: saved }]));
    const answer = JSON.stringify({ title: "T", content: Array.from({ length: 400 }, () => "chữ").join(" ") });

    const reply = await submitWebPart({ chapterId: 5, part: 2, answer });

    expect(reply).toEqual({ done: false, prompt: "PROMPT-CŨ", words: 2 });
    expect(mocks.record).not.toHaveBeenCalled();
  });
});
