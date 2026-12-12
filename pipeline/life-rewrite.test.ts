import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { chapters, videos } from "@/db/schema";
import { writeChapterStep } from "@/lib/story/service";
import { notify } from "@/lib/notify";
import { discardRenderLeftovers } from "./render-leftovers";
import { loadRewriteProgress } from "@/lib/story/rewrite-lock";
import { cleanupLifeAssets, rewriteLifeStories, rewriteStartMeta, settleRewrittenChapter, untouchedByRender } from "./life-rewrite";

vi.mock("@/lib/story/service", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/story/service")>()), writeChapterStep: vi.fn() }));
vi.mock("@/db", () => ({ db: vi.fn() }));
vi.mock("@/lib/story/rewrite-lock", () => ({ loadRewriteProgress: vi.fn(async () => "finished") }));
vi.mock("./video-meta", () => ({ metaPatchSql: (patch: unknown) => ({ patch }), metaWithoutKeysSql: (keys: unknown) => ({ without: keys }) }));
vi.mock("./render-leftovers", () => ({ discardRenderLeftovers: vi.fn(async () => undefined) }));
vi.mock("@/lib/notify", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/notify")>()), notify: vi.fn(async () => true) }));

describe("untouchedByRender — chỉ viết lại truyện của video chưa dựng gì", () => {
  it("chưa có bước xong, chưa có tài sản → được viết lại", () => {
    expect(untouchedByRender({ progress: null, assets: null })).toBe(true);
    expect(untouchedByRender({ progress: { steps: { tts: { state: "running" } } }, assets: {} })).toBe(true);
  });
  it("đã có bước xong hoặc đã có ảnh/giọng → không viết lại (phí lượt vẽ/đọc)", () => {
    expect(untouchedByRender({ progress: { steps: { tts: { state: "done" } } }, assets: null })).toBe(false);
    expect(untouchedByRender({ progress: null, assets: { long: "x" } })).toBe(false);
  });
});

describe("settleRewrittenChapter — liferewrite với cổng kịch bản (AC-14, case 26)", () => {
  const updates: { table: unknown; patch: Record<string, unknown> }[] = [];
  const chapter = { id: 7, number: 3 };
  const writeResult = { words: 11000, enough: true, warning: null as string | null, blocked: false, openingGate: null as { status: "blocked" | "pending"; reason: string | null } | null };

  beforeEach(() => {
    updates.length = 0;
    vi.mocked(notify).mockClear();
    vi.mocked(db).mockImplementation(
      () =>
        ({
          update: (table: unknown) => ({
            set: (patch: Record<string, unknown>) => {
              updates.push({ table, patch });
              return { where: async () => undefined };
            },
          }),
        }) as never,
    );
  });

  it("gate blocked: giữ draft (không set approved), giữ cờ slimRewriting, báo Telegram kèm lý do", async () => {
    const done = { ...writeResult, blocked: true, warning: "Script Doctor chấm 76/100 (dưới 80) sau 3 lượt chấm", openingGate: { status: "blocked" as const, reason: "x" } };

    const line = await settleRewrittenChapter({ videoId: 11, chapter, done });

    expect(updates).toHaveLength(0);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(line).toContain("GIỮ bản nháp");
    expect(line).toContain("Script Doctor chấm 76/100");
    expect(line).toContain("/chapters/7");
  });

  it("gate pending cũng được giữ, không duyệt", async () => {
    await settleRewrittenChapter({ videoId: 11, chapter, done: { ...writeResult, openingGate: { status: "pending", reason: null } } });
    expect(updates).toHaveLength(0);
  });

  it("gate null: duyệt chương, ghi mốc viết lại, nhả cờ slimRewriting, báo kết quả", async () => {
    const line = await settleRewrittenChapter({ videoId: 11, chapter, done: writeResult });

    expect(updates.find((u) => u.table === chapters)?.patch).toMatchObject({ status: "approved" });
    expect(updates.filter((u) => u.table === videos)).toHaveLength(2);
    expect(line).toContain("11000 từ");
    expect(notify).toHaveBeenCalledWith(line);
  });
});


describe("liferewrite rollback preserves original owner review state", () => {
  it("a failed retry restores the held draft status and keeps its existing render hold", async () => {
    const patches: { table: unknown; patch: Record<string, unknown> }[] = [];
    const originalGate = { status: "blocked", reason: "Doctor 76/100" };
    const chapter = { id: 7, number: 3, content: "Bản đã chấm", summary: "tóm tắt cũ", status: "draft", openingGate: originalGate };
    const video = { id: 11, status: "queued", progress: null, assets: null, meta: { slimRewriting: true } };
    const selectedRow = { video, chapter, series: { genre: "Chuyện đời" } };
    vi.mocked(db).mockImplementation(() => ({
      select: () => ({ from: () => ({ innerJoin: () => ({ innerJoin: () => ({ where: async () => [selectedRow] }) }) }) }),
      insert: () => ({ values: () => ({ onConflictDoNothing: async () => undefined }) }),
      update: (table: unknown) => ({ set: (patch: Record<string, unknown>) => {
        patches.push({ table, patch });
        return { where: async () => undefined };
      } }),
    }) as never);
    vi.mocked(writeChapterStep).mockRejectedValueOnce(new Error("quota"));
    await rewriteLifeStories(["11"]);
    expect(patches.filter(entry => entry.table === chapters).at(-1)?.patch).toMatchObject({ content: "Bản đã chấm", status: "draft", openingGate: originalGate });
    expect(patches.filter(entry => entry.table === videos)).toHaveLength(1);
  });
});

describe("liferewrite ép (!): khoá trước, viết xong mới xoá release/cache và tiến độ", () => {
  const written = { words: 11000, enough: true, warning: null, blocked: false, openingGate: null };
  let order: string[];
  let chapterPatches: Record<string, unknown>[];

  function mockQueuedVideo(videoOverrides: Record<string, unknown> = {}) {
    order = [];
    chapterPatches = [];
    const video = { id: 11, status: "queued", youtubeVideoId: null, progress: { steps: { tts: { state: "done" } } }, assets: { long: "x" }, meta: null, ...videoOverrides };
    const chapter = { id: 7, number: 3, content: "Bản cũ", summary: "", status: "approved", openingGate: null };
    vi.mocked(db).mockImplementation(() => ({
      select: () => ({ from: () => ({ innerJoin: () => ({ innerJoin: () => ({ where: async () => [{ video, chapter, series: { genre: "Chuyện đời" } }] }) }) }) }),
      insert: () => ({ values: () => ({ onConflictDoNothing: async () => undefined }) }),
      update: (table: unknown) => ({ set: (patch: Record<string, unknown>) => {
        if (table === videos && "assets" in patch) order.push("wipe-db");
        if (table === videos && "meta" in patch) order.push("meta");
        if (table === chapters) chapterPatches.push(patch);
        return { where: async () => undefined };
      } }),
    }) as never);
    vi.mocked(discardRenderLeftovers).mockReset().mockImplementation(async () => { order.push("discard"); });
    vi.mocked(notify).mockClear();
    vi.mocked(writeChapterStep).mockReset().mockImplementation(async () => { order.push("write"); return written; });
  }

  it("force: bật khoá, viết, rồi mới xoá release/cache và tiến độ", async () => {
    mockQueuedVideo();
    await rewriteLifeStories(["!11"]);
    expect(discardRenderLeftovers).toHaveBeenCalledWith(11);
    expect(order.indexOf("meta")).toBeLessThan(order.indexOf("write"));
    expect(order.indexOf("write")).toBeLessThan(order.indexOf("discard"));
    expect(order.indexOf("discard")).toBeLessThan(order.indexOf("wipe-db"));
  });

  it("viết hỏng: khôi phục bản cũ, KHÔNG xoá release/cache/tiến độ", async () => {
    mockQueuedVideo();
    vi.mocked(writeChapterStep).mockRejectedValue(new Error("hết quota"));
    await rewriteLifeStories(["!11"]);
    expect(discardRenderLeftovers).not.toHaveBeenCalled();
    expect(order).not.toContain("wipe-db");
    expect(chapterPatches.at(-1)).toMatchObject({ content: "Bản cũ", status: "approved" });
  });

  it("xoá release/cache lỗi: giữ khoá, báo chủ kênh chạy lại, không duyệt chương", async () => {
    mockQueuedVideo();
    vi.mocked(discardRenderLeftovers).mockRejectedValue(new Error("gh 503"));
    await rewriteLifeStories(["!11"]);
    expect(order).not.toContain("wipe-db");
    expect(chapterPatches.some((patch) => patch.status === "approved")).toBe(false);
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("chưa xoá được ảnh cũ"));
  });

  it("không force: video đã dựng dở bị bỏ qua, không đụng release/cache", async () => {
    mockQueuedVideo();
    await rewriteLifeStories(["11"]);
    expect(discardRenderLeftovers).not.toHaveBeenCalled();
    expect(order).toEqual([]);
  });

  it("video đã đăng YouTube: bỏ qua dù ép, không ghi gì", async () => {
    mockQueuedVideo({ youtubeVideoId: "abc" });
    await rewriteLifeStories(["!11"]);
    expect(discardRenderLeftovers).not.toHaveBeenCalled();
    expect(order).toEqual([]);
  });
});

describe("rewriteStartMeta — khoá và cờ dọn ảnh bật CÙNG LÚC", () => {
  it("ép (!) bật cả slimRewriting và pendingAssetCleanup; không ép chỉ bật khoá", () => {
    expect(rewriteStartMeta(true)).toEqual({ slimRewriting: true, pendingAssetCleanup: true });
    expect(rewriteStartMeta(false)).toEqual({ slimRewriting: true });
  });
});

describe("cờ pendingAssetCleanup trong vòng đời liferewrite/lifecleanup", () => {
  const written = { words: 11000, enough: true, warning: null, blocked: false, openingGate: null };
  let metaOps: unknown[];
  let chapterPatches: Record<string, unknown>[];

  function mockVideo(meta: Record<string, unknown> | null) {
    metaOps = [];
    chapterPatches = [];
    const video = { id: 11, status: "queued", youtubeVideoId: null, progress: { steps: { tts: { state: "done" } } }, assets: { long: "x" }, meta };
    const chapter = { id: 7, number: 3, content: "Truyện mới viết xong", summary: "", status: "draft", openingGate: null };
    vi.mocked(db).mockImplementation(() => ({
      select: () => ({ from: () => ({ innerJoin: () => ({ innerJoin: () => ({ where: async () => [{ video, chapter, series: { genre: "Chuyện đời" } }] }) }) }) }),
      insert: () => ({ values: () => ({ onConflictDoNothing: async () => undefined }) }),
      update: (table: unknown) => ({ set: (patch: Record<string, unknown>) => {
        if (table === videos && "meta" in patch) metaOps.push(patch.meta);
        if (table === chapters) chapterPatches.push(patch);
        return { where: async () => undefined };
      } }),
    }) as never);
    vi.mocked(discardRenderLeftovers).mockReset().mockResolvedValue(undefined);
    vi.mocked(loadRewriteProgress).mockReset().mockResolvedValue("finished");
    vi.mocked(notify).mockClear();
    vi.mocked(writeChapterStep).mockReset().mockResolvedValue(written);
  }

  it("ép + viết xong + dọn xong: cờ bật trước khi viết, chỉ xoá sau khi dọn", async () => {
    mockVideo(null);
    await rewriteLifeStories(["!11"]);
    expect(metaOps[0]).toEqual({ patch: { slimRewriting: true, pendingAssetCleanup: true } });
    expect(metaOps).toContainEqual({ without: ["pendingAssetCleanup"] });
  });

  it("ép + viết hỏng: khôi phục và xoá luôn cờ dọn ảnh", async () => {
    mockVideo(null);
    vi.mocked(writeChapterStep).mockRejectedValue(new Error("hết quota"));
    await rewriteLifeStories(["!11"]);
    expect(metaOps).toContainEqual({ without: ["slimRewriting", "pendingAssetCleanup"] });
  });

  it("ép + dọn lỗi: giữ cờ, gợi ý lệnh lifecleanup", async () => {
    mockVideo(null);
    vi.mocked(discardRenderLeftovers).mockRejectedValue(new Error("gh 503"));
    await rewriteLifeStories(["!11"]);
    expect(metaOps).not.toContainEqual({ without: ["pendingAssetCleanup"] });
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("lifecleanup:11"));
  });

  it("lifecleanup: dọn xong thì xoá cờ và chốt chương, không viết lại truyện", async () => {
    mockVideo({ slimRewriting: true, pendingAssetCleanup: true });
    await cleanupLifeAssets(["11"]);
    expect(discardRenderLeftovers).toHaveBeenCalledWith(11);
    expect(writeChapterStep).not.toHaveBeenCalled();
    expect(metaOps).toContainEqual({ without: ["pendingAssetCleanup"] });
    expect(chapterPatches.some((patch) => patch.status === "approved")).toBe(true);
  });

  it("lifecleanup: dọn lỗi thì giữ cờ, không chốt chương", async () => {
    mockVideo({ slimRewriting: true, pendingAssetCleanup: true });
    vi.mocked(discardRenderLeftovers).mockRejectedValue(new Error("gh 503"));
    await cleanupLifeAssets(["11"]);
    expect(metaOps).toEqual([]);
    expect(chapterPatches).toEqual([]);
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("lifecleanup:11"));
  });

  it("lifecleanup: video không có cờ thì bỏ qua", async () => {
    mockVideo({ slimRewriting: true });
    await cleanupLifeAssets(["11"]);
    expect(discardRenderLeftovers).not.toHaveBeenCalled();
  });

  it("lifecleanup: truyện chưa viết xong (đang chạy hoặc gián đoạn) → từ chối, không dọn, không chốt", async () => {
    for (const progress of ["running", "stalled"] as const) {
      mockVideo({ slimRewriting: true, pendingAssetCleanup: true });
      vi.mocked(loadRewriteProgress).mockResolvedValue(progress);
      await cleanupLifeAssets(["11"]);
      expect(discardRenderLeftovers).not.toHaveBeenCalled();
      expect(chapterPatches).toEqual([]);
      expect(metaOps).toEqual([]);
    }
  });

  it("lifecleanup: video đã được duyệt tay vào hàng dựng (không còn khoá) → không báo 'GIỮ bản nháp', không chốt lại chương", async () => {
    mockVideo({ pendingAssetCleanup: true });
    await cleanupLifeAssets(["11"]);
    expect(notify).toHaveBeenCalledWith(expect.not.stringContaining("GIỮ"));
    expect(chapterPatches).toEqual([]);
    expect(metaOps).toContainEqual({ without: ["pendingAssetCleanup"] });
  });

  it("ép viết lại ca kẹt (đã có cờ từ lần trước) mà viết hỏng → giữ cờ pendingAssetCleanup", async () => {
    mockVideo({ slimRewriting: true, pendingAssetCleanup: true });
    vi.mocked(writeChapterStep).mockRejectedValue(new Error("hết quota"));
    await rewriteLifeStories(["!11"]);
    expect(metaOps).not.toContainEqual(expect.objectContaining({ without: expect.arrayContaining(["pendingAssetCleanup"]) }));
  });
});
