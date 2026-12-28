import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { chapters, series, videos } from "@/db/schema";
import { createSeriesAction, rerenderAction, writeChapterAction } from "@/app/actions";
import { saveWorkflowSettings } from "@/app/studio/workflow/actions";
import { returnVideo } from "@/app/studio/actions";
import { chapterOwnerColumns, videoOwnerColumns } from "@/lib/video-owner-columns";
import { availableVideoTools, canQuickRerender, chapterApprovalMessage } from "@/lib/flow/video-tools";
import { ALL_CHANNELS_HINT, ALL_CHANNELS_LABEL } from "@/components/shell/constants/shell.constant";
import { channelProfile } from "@/lib/channel-profile";
import { readChapterWriteUsage } from "@/lib/ai/chapter-write-quota";
import { channelName } from "@/lib/channel-filter";
import { normalizePublishPolicies } from "@/lib/crew/publish-policy";
import { ACTIVE_CHANNELS } from "@/lib/story-flow/channels";
import { planChapters, writeChapterStep } from "@/lib/story/service";
import { queueVideo } from "@/lib/story/videos";
import { FOOTBALL_CHANNEL_KEY, FOOTBALL_GENRE, hasDedicatedPipeline, isFootballStory } from "./football-story";

const mocks = vi.hoisted(() => ({
  owner: { channel: "bong-da", genre: "Bóng đá" } as Record<string, unknown>,
  existing: [] as { id: number }[],
  inserted: vi.fn(), updated: vi.fn(), conflict: vi.fn(), ai: vi.fn(), fetch: vi.fn(), columns: vi.fn(), lookup: vi.fn(),
}));

function chain(rows: unknown[]): unknown {
  const target = Promise.resolve(rows);

  return new Proxy({}, { get: (_, key) => key === "then" ? target.then.bind(target) : () => chain(rows) });
}

vi.mock("@/db", () => ({
  db: () => ({
    select: (columns?: Record<string, unknown>) => ({
      from: (table: unknown) => {
        mocks.columns(columns);
        const onlyId = columns && Object.keys(columns).length === 1;
        if (table === videos && onlyId) return { where: async (condition: unknown) => {
          mocks.lookup(condition);

          return mocks.existing;
        } };
        if (table === videos) return chain([{ status: "failed", uploadStatus: "none", slimRewriting: false, qc: null, assets: { "long.mp4": 17 }, meta: {}, ...mocks.owner }]);
        if (table === series) return chain([{ id: 1, title: "t", ...mocks.owner }]);
        if (table === chapters) return chain([{ id: 5, seriesId: 1, number: 1, status: "outline", content: "", ...mocks.owner }]);

        return chain([]);
      },
    }),
    insert: (table: unknown) => ({ values: (values: unknown) => {
      mocks.inserted(table, values);

      return { returning: async () => [{ id: 41 }], onConflictDoUpdate: async (clause: unknown) => mocks.conflict(clause) };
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

  return { withReservedTransaction: (work: (tx: unknown) => unknown) => work({ ...db(), execute: async () => [] }) };
});
vi.mock("@/lib/ai/studio-pause", async (original) => ({ ...(await original<object>()), studioAiPaused: async () => false }));
vi.mock("@/lib/ai", async (original) => ({ ...(await original<object>()), textProvider: mocks.ai }));
vi.mock("@/lib/prompts/store", async (original) => ({ ...(await original<object>()), ensurePromptPack: async () => undefined }));
vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: async () => true }));
vi.mock("next/cache", async (original) => ({ ...(await original<object>()), revalidatePath: vi.fn(), updateTag: vi.fn() }));

const life = { channel: "chuyen-doi", genre: "Chuyện đời" };
const football = { channel: "bong-da", genre: "Bóng đá" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.owner = football;
  mocks.existing = [];
  vi.stubEnv("GITHUB_ACTIONS", "");
  vi.stubEnv("GH_REPO", "test/repo");
  vi.stubEnv("GH_TOKEN", "fixture-token");
  mocks.fetch.mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("nhận diện kênh bóng đá", () => {
  it("khoá kênh, thể loại và predicate pipeline riêng", () => {
    expect([FOOTBALL_CHANNEL_KEY, FOOTBALL_GENRE]).toEqual(["bong-da", "Bóng đá"]);
    expect(isFootballStory(football)).toBe(true);
    expect(isFootballStory(life)).toBe(false);
    expect(hasDedicatedPipeline(football)).toBe(true);
    expect(hasDedicatedPipeline({ genre: "Lịch sử" })).toBe(true);
    expect(hasDedicatedPipeline(life)).toBe(false);
  });

  it("hồ sơ kênh, tên kênh, kênh đang chạy và chính sách đăng giữ khoá thứ ba", () => {
    expect(channelProfile("bong-da").youtubeTitle).toBe("Bóng Đá Cà Khịa");
    expect(channelName("bong-da")).toBe("Bóng Đá Cà Khịa");
    expect(channelProfile("chuyen-doi").youtubeTitle).toBe("Chuyện Đời Lắng Đọng");
    expect(ACTIVE_CHANNELS).toEqual(["chuyen-doi", "lich-su", "bong-da", "trinh-tham"]);
    expect(normalizePublishPolicies({ "bong-da": "approve", "chuyen-doi": "auto", la: "auto" })).toEqual({ "bong-da": "approve", "chuyen-doi": "auto" });
  });

  it("lưu quy trình gộp vào giá trị cũ, không làm rơi chính sách kênh bóng đá đã lưu", async () => {
    const form = new FormData();
    const fields = { pass: "90", light: "80", revise: "60", historyPolicy: "auto", lifePolicy: "hybrid" };
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    await expect(saveWorkflowSettings({}, form)).resolves.toEqual({ ok: "Đã lưu quy trình." });
    const conflict = new PgDialect().sqlToQuery(mocks.conflict.mock.calls[0][0].set.value as SQL);
    expect(conflict.sql).toBe('case when jsonb_typeof("app_settings"."value") = \'object\' then "app_settings"."value" || excluded.value else excluded.value end');
  });

  it("câu duyệt chương bóng đá không nói đang render", () => {
    const base = { approved: true, openingGate: null };
    expect(chapterApprovalMessage({ ...base, genre: "Bóng đá", channel: "bong-da" })).toBe("Đã duyệt — kênh bóng đá chưa có đường dựng, video đang chờ.");
    expect(chapterApprovalMessage({ ...base, genre: "Chuyện đời", channel: "chuyen-doi" })).toBe("Đã duyệt — đang render video.");
    expect(chapterApprovalMessage({ ...base, approved: false, genre: "Bóng đá", channel: "bong-da" })).toBe("Đã bỏ duyệt.");
    expect(chapterApprovalMessage({ approved: true, openingGate: { status: "blocked" }, genre: "Chuyện đời", channel: "chuyen-doi" })).toBe("Đã duyệt tay — bỏ qua cổng mở đầu/kịch bản trượt luật, đang render video.");
  });

  it("công cụ video: bóng đá không có nút dựng lại, kênh khác giữ nguyên", () => {
    const video = { status: "ready" as const, uploadStatus: "none" as const, youtubeVideoId: null, slimRewriting: false, life: false, hasExport: true };
    expect(availableVideoTools({ ...video, genre: "Bóng đá", channel: "bong-da" })).toEqual([]);
    expect(availableVideoTools({ ...video, genre: "Tiên hiệp", channel: "bong-da" })).toEqual([]);
    expect(availableVideoTools({ ...video, genre: "Tiên hiệp", channel: "main" })).toEqual(["rerender"]);
    expect(availableVideoTools({ ...video, status: "held", genre: "Bóng đá", channel: "bong-da" })).toEqual(["requc"]);
    expect(canQuickRerender({ status: "failed", slimRewriting: false, genre: "Bóng đá" }, true)).toBe(false);
    expect(canQuickRerender({ status: "failed", slimRewriting: false, genre: "Chuyện đời" }, false)).toBe(true);
  });

  it("tên lựa chọn gộp không còn nói hai kênh", () => {
    expect([ALL_CHANNELS_LABEL, ALL_CHANNELS_HINT]).toEqual(["Tất cả kênh", "Các kênh chủ lực"]);
  });

  it("Trả lại video bóng đá là bỏ bản đó, không đưa về hàng đợi", async () => {
    await returnVideo(7, "sửa lại mở đầu", 17);

    expect(mocks.updated).toHaveBeenCalledWith(expect.objectContaining({ status: "failed", uploadStatus: "none" }));
    expect(mocks.updated).not.toHaveBeenCalledWith(expect.objectContaining({ status: "queued" }));
    const [[patch]] = mocks.updated.mock.calls as [[{ meta: SQL }]];
    expect(new PgDialect().sqlToQuery(patch.meta).params).toContain('{"footballDropped":"sửa lại mở đầu"}');
  });

  it("Render lại từ chối bộ thể loại khác trên kênh bóng đá, đọc đúng cột thể loại và kênh", async () => {
    mocks.owner = { channel: "bong-da", genre: "Tiên hiệp" };
    await expect(rerenderAction(7)).resolves.toEqual({ error: expect.stringContaining("pipeline riêng") });
    const columns = mocks.columns.mock.calls[0][0];
    const read = [columns.genre, columns.channel].map((column) => new PgDialect().sqlToQuery(column as SQL).sql);
    expect(read).toEqual([
      '(select s.genre from chapters c join series s on s.id = c.series_id where c.id = "videos".chapter_id)',
      '(select s.channel from chapters c join series s on s.id = c.series_id where c.id = "videos".chapter_id)',
    ]);
    expect(mocks.updated).not.toHaveBeenCalled();
  });

  it("cột chủ sở hữu của video và chương đọc đúng cột", () => {
    const text = (column: unknown) => new PgDialect().sqlToQuery(column as SQL).sql;
    expect([chapterOwnerColumns.genre, chapterOwnerColumns.channel].map(text)).toEqual([
      '(select s.genre from series s where s.id = "chapters".series_id)',
      '(select s.channel from series s where s.id = "chapters".series_id)',
    ]);
    expect(text(videoOwnerColumns.channel)).toBe('(select s.channel from chapters c join series s on s.id = c.series_id where c.id = "videos".chapter_id)');
  });

  it("duyệt chương bóng đá tìm video đúng theo chương", async () => {
    await queueVideo(5, { ownerApproval: true });
    const lookup = mocks.lookup.mock.calls[0][0];
    expect(new PgDialect().sqlToQuery(lookup as SQL)).toMatchObject({ sql: '"videos"."chapter_id" = $1', params: [5] });
  });
});

describe("web không viết hay tạo video sai pipeline cho bóng đá", () => {
  it("duyệt chương hai lần chỉ có một video và không dispatch render.yml", async () => {
    expect(await queueVideo(5, { ownerApproval: true })).toBe(41);
    mocks.existing = [{ id: 41 }];
    expect(await queueVideo(5, { ownerApproval: true })).toBe(41);
    expect(mocks.inserted).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("phản ví dụ: chuyện đời duyệt vẫn tạo video và dispatch như cũ", async () => {
    mocks.owner = life;
    mocks.existing = [{ id: 40 }];
    expect(await queueVideo(5, { ownerApproval: true })).toBe(41);
    expect(mocks.inserted).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it("nút viết chương báo lỗi và hoàn suất, không tiêu suất của kênh khác", async () => {
    await expect(writeChapterAction(5, "start")).resolves.toEqual({ error: expect.stringContaining("pipeline riêng") });
    expect((await readChapterWriteUsage()).used).toBe(0);
    expect(mocks.ai).not.toHaveBeenCalled();
  });

  it("lên dàn ý và viết chương ở tầng service đều từ chối, không gọi AI", async () => {
    await expect(planChapters(1, 3)).rejects.toThrow("pipeline riêng");
    await expect(writeChapterStep(5, "start")).rejects.toThrow("pipeline riêng");
    expect(mocks.ai).not.toHaveBeenCalled();
  });

  it("không tạo bộ truyện chung trên kênh bóng đá", async () => {
    const form = new FormData();
    form.set("channel", "bong-da");
    form.set("idea", "Một ý tưởng đủ dài để qua kiểm tra");
    await expect(createSeriesAction({}, form)).resolves.toEqual({ error: expect.stringContaining("pipeline riêng") });
    expect(mocks.ai).not.toHaveBeenCalled();
    expect(mocks.inserted).not.toHaveBeenCalled();
  });

  it("nút Render lại báo lỗi, không xếp hàng", async () => {
    await expect(rerenderAction(7)).resolves.toEqual({ error: expect.stringContaining("bóng đá") });
    expect(mocks.updated).not.toHaveBeenCalled();
  });
});
