import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { aiUsage, chapters, series, videos } from "@/db/schema";
import { compileSeries } from "./compile";
import { runDaily } from "./daily";
import { newSeries, seriesCommand } from "./new-series";
import { renderVideo } from "./render";
import { reserveRenderJobs, sortRenderQueue } from "./render-dispatch";
import { requeueStuck } from "./render-liveness";

const mocks = vi.hoisted(() => ({
  seriesRows: [] as Record<string, unknown>[],
  videoRows: [] as Record<string, unknown>[],
  where: vi.fn(), inserted: vi.fn(), updated: vi.fn(), compileState: vi.fn(), draft: vi.fn(),
}));

function chain(rows: unknown[]): unknown {
  const target = Promise.resolve(rows);

  return new Proxy({}, { get: (_, key) => {
    if (key === "then") return target.then.bind(target);

    return (argument: unknown) => {
      if (key === "where") mocks.where(argument);

      return chain(rows);
    };
  } });
}

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: (table: unknown) => {
      if (table === series) return chain(mocks.seriesRows);
      if (table === videos) return chain(mocks.videoRows);
      if (table === chapters) return chain([{ id: 5, seriesId: 1, number: 1 }]);
      if (table === aiUsage) return chain([]);

      return chain([]);
    } }),
    insert: (table: unknown) => ({ values: (values: unknown) => {
      mocks.inserted(table, values);

      return chain([{ id: 9 }]);
    } }),
    update: () => ({ set: (patch: unknown) => {
      mocks.updated(patch);

      return chain([]);
    } }),
    execute: async () => [],
  }),
}));
vi.mock("@/db/transaction", async () => {
  const { db } = await import("@/db");

  return { withReservedTransaction: (work: (tx: unknown) => unknown) => work(db()) };
});
vi.mock("@/lib/ai/studio-pause", async (original) => ({ ...(await original<object>()), studioAiPaused: async () => false }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/notify", () => ({ WEB_URL: "http://localhost", escapeHtml: String, notify: vi.fn() }));
vi.mock("@/lib/prompts/store", async (original) => ({ ...(await original<object>()), loadPromptPack: vi.fn() }));
vi.mock("@/lib/crew/stale-jobs", () => ({ closeStaleCrewJobs: async () => 0 }));
vi.mock("@/lib/websub", () => ({ ensureWebsub: async () => "ok" }));
vi.mock("@/lib/story/web-writer", () => ({ webWritesSeries: async () => true }));
vi.mock("@/lib/story/service", async (original) => ({ ...(await original<object>()), draftBible: mocks.draft }));
vi.mock("@/lib/ai/chapter-write-quota", async (original) => ({ ...(await original<object>()), chapterWritesRemainFor: async () => false }));
vi.mock("./comment",() => ({ commentOnPublished: async () => undefined, postPendingCreditComments: async () => undefined }));
vi.mock("./companion-comment", () => ({ commentOnLegacyCompanionShorts: async () => undefined }));
vi.mock("./companion-short", async (original) => ({ ...(await original<object>()), resumeCompanionShorts: async () => undefined }));
vi.mock("./schedule", async (original) => ({ ...(await original<object>()), rotateSchedule: async () => undefined }));
vi.mock("./opening-gate-sweep", () => ({ regradeOpeningGateBacklog: async () => undefined }));
vi.mock("./render-publication", async (original) => ({ ...(await original<object>()), settlePendingRenderChannels: async () => undefined }));
vi.mock("./crew/analyst-job", () => ({ runAnalyst: async () => undefined }));
vi.mock("./crew/research-job", () => ({ runResearch: async () => undefined }));
vi.mock("./crew/daily-brief", () => ({ dailyBrief: async () => undefined }));
vi.mock("./trends", () => ({ scanTrends: async () => undefined, trendsScannedToday: async () => true }));
vi.mock("./music-generate", () => ({ warmMusicLibrary: async () => undefined }));
vi.mock("./sfx-release", () => ({ warmSfxRelease: async () => undefined }));
vi.mock("./compile", async (original) => ({
  ...(await original<typeof import("./compile")>()), compileState: mocks.compileState, seriesRows: async () => [],
}));

const football = { id: 1, title: "Bộ bóng đá", genre: "Bóng đá", channel: "bong-da", autopilot: true, autoApprove: false, episodeChapters: 0, chaptersPerDay: 2, targetWords: 1500 };
const life = { ...football, id: 2, title: "Bộ chuyện đời", genre: "Chuyện đời", channel: "chuyen-doi" };
const xianxia = { ...football, id: 3, title: "Bộ tiên hiệp", genre: "Tiên hiệp", channel: "main" };
const dialect = new PgDialect();
const whereParams = () => mocks.where.mock.calls.flatMap(([condition]) => condition ? dialect.sqlToQuery(condition as SQL).params : []);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.seriesRows = [];
  mocks.videoRows = [];
  mocks.compileState.mockResolvedValue({ batch: undefined, rows: [] });
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "table").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("vòng chung bỏ qua bóng đá", () => {
  it("daily không viết và không gộp bộ bóng đá, bộ khác vẫn chạy", async () => {
    mocks.seriesRows = [football, life, xianxia];
    await runDaily();
    const lines = vi.mocked(console.log).mock.calls.map(([line]) => line);
    expect(lines).toContain("▶ Bộ chuyện đời");
    expect(lines).toContain("▶ Bộ tiên hiệp");
    expect(lines).not.toContain("▶ Bộ bóng đá");
    expect(mocks.compileState.mock.calls.map(([owner]) => owner.id)).toEqual([3]);
  });

  it("gộp tay theo id cũng không gộp bộ bóng đá", async () => {
    mocks.seriesRows = [football];
    await compileSeries(1);
    expect(mocks.compileState).not.toHaveBeenCalled();
    expect(mocks.inserted).not.toHaveBeenCalled();
  });

  it("hàng dựng và trần dựng loại bóng đá, giữ chuyện đời", async () => {
    const queue = [{ ...football, id: 1 }, { ...life, id: 2 }];
    expect(sortRenderQueue(queue).map((row) => row.id)).toEqual([2]);
    await reserveRenderJobs();
    const excluded = whereParams().filter((value) => value === "Bóng đá");
    expect(excluded.length).toBeGreaterThanOrEqual(2);
  });

  it("requeueStuck không trả video bóng đá về hàng đợi", async () => {
    const old = new Date(Date.now() - 60 * 60_000);
    mocks.videoRows = [{ id: 11, updatedAt: old, runUrl: null, genre: "Bóng đá" }, { id: 12, updatedAt: old, runUrl: null, genre: "Chuyện đời" }];
    await requeueStuck();
    const write = dialect.sqlToQuery(mocks.where.mock.calls.at(-1)?.[0] as SQL);
    expect(write.params).toContain(12);
    expect(write.params).not.toContain(11);
  });

  it("requeueStuck chỉ có video bóng đá thì không ghi gì", async () => {
    mocks.videoRows = [{ id: 11, updatedAt: new Date(0), runUrl: null, genre: "Bóng đá" }];
    await requeueStuck();
    expect(mocks.updated).not.toHaveBeenCalled();
  });

  it("dựng theo id báo lỗi rõ, không chạm video", async () => {
    mocks.videoRows = [{ id: 7, chapterId: 5, meta: null, status: "queued" }];
    mocks.seriesRows = [football];
    await expect(renderVideo(7)).rejects.toThrow("bóng đá");
    expect(mocks.updated).not.toHaveBeenCalled();
  });
});

describe("newfootball", () => {
  it("tạo bộ tắt hết tự động, không Short, không chế độ tập", async () => {
    await seriesCommand("newfootball");
    expect(mocks.inserted).toHaveBeenCalledTimes(1);
    expect(mocks.inserted.mock.calls[0][1]).toMatchObject({
      genre: "Bóng đá", channel: "bong-da", autopilot: false, autoApprove: false, autoPublish: false, makeShort: false, episodeChapters: 0,
    });
    expect(mocks.draft).not.toHaveBeenCalled();
  });

  it("đã có bộ thì không tạo trùng", async () => {
    mocks.seriesRows = [football];
    await seriesCommand("newfootball");
    expect(mocks.inserted).not.toHaveBeenCalled();
  });

  it("newseries không lấy bộ bóng đá làm mẫu cấu hình", async () => {
    mocks.seriesRows = [{ ...football, ttsVoice: "giong-bong-da" }];
    mocks.draft.mockResolvedValue({ title: "Mới", premise: "p", bible: "b" });
    await newSeries(["hethong"]);
    expect(mocks.inserted.mock.calls[0][1]).not.toMatchObject({ ttsVoice: "giong-bong-da" });
  });
});
