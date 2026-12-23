import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pasteStoryAction } from "@/app/chapters/[id]/actions";
import { rememberNewStoryTarget, sizedLifeStory } from "./life-target";
import { acceptOwnerRewrite, commitOwnerRewrite } from "./owner-feedback";
import type { Chapter, Series } from "@/db/schema";

const mocks = vi.hoisted(() => ({ rows: vi.fn<() => Promise<unknown[]>>(), upsert: vi.fn<(row: unknown) => Promise<void>>(), execute: vi.fn<(query: unknown) => Promise<unknown[]>>(), save: vi.fn<() => Promise<void>>() }));

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ where: mocks.rows }) }),
    insert: () => ({ values: (row: unknown) => ({ onConflictDoUpdate: () => mocks.upsert(row) }) }),
  }),
}));
vi.mock("@/db/transaction", () => ({
  withReservedTransaction: (work: (connection: unknown) => unknown) => {
    const locked = Promise.resolve([{ id: 40, seriesId: 3, number: 40, content: "bản cũ" }]);
    const selection = { from: () => selection, where: () => selection, for: () => locked };
    const update = () => ({ set: () => ({ where: () => Promise.resolve() }) });

    return Promise.resolve(work({ execute: mocks.execute, select: () => selection, update }));
  },
}));
vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: () => Promise.resolve(true) }));
vi.mock("@/app/actions", () => ({ attempt: async (work: () => Promise<unknown>) => { await work(); return {}; }, setApprovedAction: () => Promise.resolve({ ok: true }) }));
vi.mock("@/lib/story/service", () => ({ getChapter: () => Promise.resolve({ id: 40, title: "Chương", outline: "dàn ý" }) }));
vi.mock("@/lib/story/chapter-edits", () => ({ saveOwnerChapterDraft: mocks.save }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.rows.mockResolvedValue([]);
});

describe("AC-5 truyện chủ kênh dán và viết lại theo góp ý theo mức mới", () => {
  it("dán truyện thì ghi mục tiêu 17.000 cho chương", async () => {
    const form = new FormData();
    form.set("paste", Array.from({ length: 400 }, () => "chữ").join(" "));

    await pasteStoryAction(40, {}, form);

    expect(mocks.upsert).toHaveBeenCalledWith({ key: "lifeTargetWords:40", value: 17000 });
  });

  it.each([
    { rows: [{ content: "" }], times: 1 },
    { rows: [{ content: "truyện đã có" }], times: 0 },
  ])("lưu tay vào chương $rows thì ghi mục tiêu $times lần", async ({ rows, times }) => {
    mocks.rows.mockResolvedValue(rows);

    await rememberNewStoryTarget(40);

    expect(mocks.upsert).toHaveBeenCalledTimes(times);
  });

  it("viết lại theo góp ý nhận mục tiêu mới, không đọc mục tiêu cũ", async () => {
    mocks.execute.mockImplementation(query => {
      const text = new PgDialect().sqlToQuery(query as SQL).sql;
      const replies: [RegExp, unknown[]][] = [
        [/pg_try_advisory_xact_lock/u, [{ acquired: true }]],
        [/from chapter_feedback/u, [{ id: 2, body: "Góp ý", used_at: null }]],
        [/insert into app_settings/u, [{ key: "claim" }]],
        [/from series/u, [{ genre: "Chuyện đời", target_words: 25000 }]],
      ];

      return Promise.resolve(replies.find(([pattern]) => pattern.test(text))?.[1] ?? []);
    });

    const claim = await acceptOwnerRewrite({ chapterId: 40, feedbackId: 2 });

    expect(claim).toMatchObject({ targetWords: 17000, recordsLifeTarget: true });
  });

  it("lượt viết lại dùng mục tiêu đã nhận cho mọi bước", async () => {
    const story = { genre: "Chuyện đời", targetWords: 25000 } as unknown as Series;

    await expect(sizedLifeStory({ story, chapterId: 40, startsNewStory: false, rewriteTarget: 17000 })).resolves.toMatchObject({ targetWords: 17000 });
    expect(mocks.rows).not.toHaveBeenCalled();
  });
});

describe("AC-5 ghi mục tiêu khi bản viết lại theo góp ý được lưu", () => {
  const source = { id: 40, seriesId: 3, number: 40, content: "bản cũ" } as unknown as Chapter;

  it.each([
    { recordsLifeTarget: true, times: 1 },
    { recordsLifeTarget: false, times: 0 },
  ])("truyện đời $recordsLifeTarget thì ghi mục tiêu $times lần", async ({ recordsLifeTarget, times }) => {
    const statements: unknown[][] = [];
    mocks.execute.mockImplementation(query => {
      const { sql: text, params } = new PgDialect().sqlToQuery(query as SQL);
      if (params.includes("lifeTargetWords:40")) {
        statements.push(params);
      }
      const replies: [string, unknown[]][] = [
        ["pg_try_advisory_xact_lock", [{ acquired: true }]],
        ["from chapter_feedback", [{ id: 2, body: "Góp ý", used_at: null }]],
        ["delete from app_settings", [{ key: "claim" }]],
      ];

      return Promise.resolve(replies.find(([part]) => text.includes(part))?.[1] ?? []);
    });
    const claim = { source, token: "claim", targetWords: 17000, recordsLifeTarget, body: "Góp ý" };

    await expect(commitOwnerRewrite({ chapterId: 40, feedbackId: 2 }, claim, source)).resolves.toBe(true);

    expect(statements).toHaveLength(times);
  });
});
