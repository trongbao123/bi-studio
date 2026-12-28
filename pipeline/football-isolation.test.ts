import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { aiUsage, chapters, series, videos } from "@/db/schema";
import { compileSeries } from "./compile";
import { runDaily } from "./daily";
import { firstPerson, newHistorySeries, newLifeSeries, newSeries, seriesCommand } from "./new-series";
import { applySystem } from "./he-thong";
import { buildHistoryVideo, historyAuto, recheckHistoryScript, writeHistoryScript } from "./history-script";
import { rethumb } from "./rethumb";
import { redoSeo } from "./seo-redo";
import { renderVideo, rerenderNow } from "./render";
import { reserveRenderJobs, sortRenderQueue } from "./render-dispatch";
import { requeueStuck } from "./render-liveness";

const mocks = vi.hoisted(() => ({
  seriesRows: [] as Record<string, unknown>[],
  videoRows: [] as Record<string, unknown>[],
  where: vi.fn(), columns: vi.fn(), inserted: vi.fn(), updated: vi.fn(), compileState: vi.fn(), draft: vi.fn(),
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
    select: (columns?: Record<string, unknown>) => ({ from: (table: unknown) => {
      mocks.columns(columns);
      if (table === series) return chain(mocks.seriesRows);
      if (table === videos) return chain(mocks.videoRows);
      if (table === chapters) return chain([{ id: 5, seriesId: 1, number: 1, content: "x", status: "draft" }]);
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
    expect(vi.mocked(console.log).mock.calls).toEqual([["⏭ Bộ bóng đá: Kênh bóng đá có pipeline riêng — luồng truyện chung không viết hay dựng cho kênh này."]]);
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

  it("kênh trinh thám: không gộp, không dựng, không trả về hàng đợi", async () => {
    const detective = { ...football, title: "Bộ trinh thám", genre: "Trinh thám", channel: "trinh-tham" };
    mocks.seriesRows = [detective];
    await compileSeries(1);
    expect(vi.mocked(console.log).mock.calls).toEqual([[expect.stringContaining("Bộ trinh thám: Kênh trinh thám")]]);
    mocks.videoRows = [{ id: 7, chapterId: 5, meta: null, status: "queued" }];
    await expect(renderVideo(7)).rejects.toThrow("trinh thám");
    mocks.videoRows = [{ ...detective, id: 11, updatedAt: new Date(0), runUrl: null }];
    await requeueStuck();
    expect(mocks.updated).not.toHaveBeenCalled();
    expect(mocks.inserted).not.toHaveBeenCalled();
  });
});

const historyOnFootballChannel = { ...football, genre: "Lịch sử", targetWords: 7000 };
const idCommands: [string, () => Promise<unknown>][] = [
  ["rerender:", () => rerenderNow(7)],
  ["historyvideo:", () => buildHistoryVideo(7)],
  ["historyscript:", () => writeHistoryScript(1)],
  ["historyauto:", () => historyAuto(1)],
  ["factcheck:", () => recheckHistoryScript("5")],
  ["pov:", () => firstPerson([1])],
  ["hethong:", () => applySystem(1)],
  ["thumbs:", () => rethumb(7)],
  ["seo:", () => redoSeo(7)],
  ["newlife:bong-da", () => newLifeSeries("bong-da")],
  ["newhistory:bong-da", () => newHistorySeries("bong-da")],
];

describe("lệnh theo ID từ chối bóng đá trước mọi lệnh ghi", () => {
  it.each(idCommands)("%s", async (_, run) => {
    mocks.seriesRows = [historyOnFootballChannel];
    mocks.videoRows = [{ ...historyOnFootballChannel, id: 7, chapterId: 5, status: "ready", uploadStatus: "none", meta: { title: "t" }, youtubeVideoId: null }];
    if (_ === "thumbs:") mocks.videoRows = [{ ...mocks.videoRows[0], id: 7, youtubeVideoId: "yt" }];
    if (_.startsWith("new")) mocks.seriesRows = [];
    await expect(run()).rejects.toThrow("pipeline riêng");
    expect(mocks.updated).not.toHaveBeenCalled();
    expect(mocks.inserted).not.toHaveBeenCalled();
  });
});

describe("câu SQL và tham số của các bộ lọc bóng đá", () => {
  const text = (value: unknown) => dialect.sqlToQuery(value as SQL);
  const statement = (value: unknown) => {
    const { sql, params } = text(value);

    return { sql, params };
  };
  const queries = () => mocks.where.mock.calls.flatMap(([condition]) => condition ? [statement(condition)] : []);

  it("hàng dựng và trần dựng", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-23T00:00:00Z") });
    await reserveRenderJobs();
    vi.useRealTimers();
    const sharedRenderer = '(("series"."genre" is distinct from $1 and ("series"."genre" is distinct from $2 and "series"."channel" is distinct from $3 and "series"."genre" is distinct from $4 and "series"."channel" is distinct from $5) and "videos"."meta"->\'manualEditLease\' is null) and ';
    const queued = `${sharedRenderer}"series"."autopilot" = $6 and "videos"."status" = $7 and not exists (
    select 1 from "crew_jobs"
    where "crew_jobs"."video_id" = "videos"."id" and "crew_jobs"."run_url" = "videos"."run_url"
      and "crew_jobs"."role" = 'film-editor' and "crew_jobs"."model" = 'người' and "crew_jobs"."status" = 'running'
  ) and "videos"."meta"->>'slimRewriting' is distinct from 'true' and true and coalesce(("videos"."meta"->>'renderDispatchedAt')::timestamptz, 'epoch'::timestamptz) < $8::timestamptz)`;
    const inFlight = `${sharedRenderer}(("videos"."status" = $6 and "videos"."meta"->'compilation' is null) or ("videos"."status" = $7 and not (coalesce(("videos"."meta"->>'renderDispatchedAt')::timestamptz, 'epoch'::timestamptz) < $8::timestamptz))))`;
    const cutoff = "2026-12-22T23:30:00.000Z";
    const renderQueries = queries().filter((query) => query.sql.includes('"series"'));
    expect(renderQueries).toEqual([
      { sql: queued, params: ["Lịch sử", "Bóng đá", "bong-da", "Trinh thám", "trinh-tham", true, "queued", cutoff] },
      { sql: inFlight, params: ["Lịch sử", "Bóng đá", "bong-da", "Trinh thám", "trinh-tham", "rendering", "queued", cutoff] },
    ]);
  });

  it("lượt claim video lịch sử bỏ qua video đang chờ đối soát", async () => {
    mocks.seriesRows = [{ ...football, genre: "Lịch sử", channel: "lich-su" }];
    mocks.videoRows = [{ chapterId: 5, meta: null }];
    await buildHistoryVideo(7);
    const claim = queries().at(-1);
    expect(claim?.sql).toContain(`coalesce("videos"."upload_error", '') not like`);
    expect(claim?.params).toContain("CẦN ĐỐI SOÁT YOUTUBE:%");
  });

  it("kiểm trùng newfootball", async () => {
    await seriesCommand("newfootball");
    expect(queries()).toEqual([{ sql: '"series"."genre" = $1 or "series"."channel" = $2', params: ["Bóng đá", "bong-da"] }]);
  });

  it("requeueStuck đọc cả thể loại và kênh của bộ", async () => {
    await requeueStuck();
    expect(Object.keys(mocks.columns.mock.calls[0][0])).toEqual(["id", "updatedAt", "runUrl", "genre", "channel"]);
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
