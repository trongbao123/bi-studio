import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Chapter } from "@/db/schema";
import { saveOwnerChapterDraft } from "./chapter-edits";
import { LIFE_OPENING_MAX_REWRITES, LIFE_SCENE_OPENING_RULE } from "./constants/life-opening.constant";
import { WebWriteEventKind } from "./enums/WebWriteEventKind.enum";
import { submitWebPart } from "./web-writer";

const mocks = vi.hoisted(() => ({ db: vi.fn(), record: vi.fn(), notify: vi.fn(), readTarget: vi.fn(), startTarget: vi.fn() }));

vi.mock("@/db", () => ({ db: mocks.db }));
vi.mock("./life-elder-hold", () => ({ hasLifeElderRewriteHold: () => Promise.resolve(false) }));
vi.mock("./web-writer-log", () => ({ recordWebWriteEvent: mocks.record }));
vi.mock("./videos", () => ({ queueVideo: vi.fn() }));
vi.mock("./chapter-edits", () => ({ saveOwnerChapterDraft: vi.fn() }));
vi.mock("./life-target", () => ({ readLifeTarget: mocks.readTarget, startLifeTarget: mocks.startTarget }));
vi.mock("@/lib/notify", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/notify")>()), notify: mocks.notify }));

function fakeDb({ saved, results }: { saved: unknown[]; results: unknown[] }) {
  const pending = [...results];
  const chain: unknown = new Proxy(() => undefined, {
    get: (_target, prop) => {
      if (prop === "then") {
        return (resolve: (value: unknown) => void) => resolve(pending.shift());
      }

      return (argument?: { value?: unknown }) => {
        if (prop === "values") {
          saved.push(argument?.value);
        }

        return chain;
      };
    },
  });

  return chain;
}

const CHAPTER = { id: 5, seriesId: 3, number: 40, title: "Chương", outline: "dàn ý", status: "outline", content: "" } as unknown as Chapter;
const filler = Array.from({ length: 400 }, () => "chữ").join(" ");
const JUMP = "Ba tuần trước, ông Tâm còn khoẻ.";
const answerOf = (opening: string) => JSON.stringify({ title: "T", content: `${opening}\n\n${filler}.` });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.readTarget.mockResolvedValue(17000);
});

describe("AC-4 yêu cầu viết lại hồi đầu quay ngược thời gian", () => {
  it("lần đầu: không gom hồi, trả prompt viết lại kèm luật, giữ số lượt đã dùng", async () => {
    const saved: unknown[] = [];
    mocks.db.mockReturnValue(fakeDb({ saved, results: [[CHAPTER]] }));

    const reply = await submitWebPart({ chapterId: 5, part: 1, answer: answerOf(JUMP) });

    expect(reply.done).toBe(false);
    expect(reply.words).toBe(0);
    expect(reply.prompt).toContain(JUMP);
    expect(reply.prompt).toContain(LIFE_SCENE_OPENING_RULE);
    expect(reply.prompt).toContain("\"content\"");
    expect(saved[0]).toMatchObject({ content: "", parts: 0, openingRewrites: 1, lastPart: 1, nextPrompt: reply.prompt });
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ kind: WebWriteEventKind.OpeningRewrite }));
  });

  it("bản viết lại đạt thì thành hồi đầu của bản nháp", async () => {
    const saved: unknown[] = [];
    const pending = { content: "", parts: 0, finalRequested: false, openingRewrites: 1, lastPart: 1, nextPrompt: "P" };
    mocks.db.mockReturnValue(fakeDb({ saved, results: [[CHAPTER], [{ value: pending }]] }));

    const reply = await submitWebPart({ chapterId: 5, part: 2, answer: answerOf("Ông Tâm đứng dậy.") });

    expect(reply.done).toBe(false);
    expect(saved[0]).toMatchObject({ parts: 1, lastPart: 2 });
    expect((saved[0] as { content: string }).content.startsWith("Ông Tâm đứng dậy.")).toBe(true);
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it("hết lượt thì vẫn nhận truyện và báo chủ kênh", async () => {
    const saved: unknown[] = [];
    const pending = { content: "", parts: 0, finalRequested: false, openingRewrites: LIFE_OPENING_MAX_REWRITES, lastPart: 2, nextPrompt: "P" };
    mocks.db.mockReturnValue(fakeDb({ saved, results: [[CHAPTER], [{ value: pending }]] }));

    const reply = await submitWebPart({ chapterId: 5, part: 3, answer: answerOf(JUMP) });

    expect(saved[0]).toMatchObject({ parts: 1 });
    expect(reply.done).toBe(false);
    expect(mocks.notify).toHaveBeenCalledWith(expect.stringContaining("quay ngược"));
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ kind: WebWriteEventKind.OpeningKept }));
    expect(vi.mocked(saveOwnerChapterDraft)).not.toHaveBeenCalled();
  });

  it("hồi sau hồi đầu nhắc mốc cũ thì không bắt viết lại", async () => {
    const saved: unknown[] = [];
    const draft = { content: "đã gom", parts: 1, finalRequested: false, lastPart: 1, nextPrompt: "P" };
    mocks.db.mockReturnValue(fakeDb({ saved, results: [[CHAPTER], [{ value: draft }]] }));

    await submitWebPart({ chapterId: 5, part: 2, answer: answerOf(JUMP) });

    expect(saved[0]).toMatchObject({ parts: 2 });
  });
});
