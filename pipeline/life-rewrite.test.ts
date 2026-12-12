import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { chapters, videos } from "@/db/schema";
import { writeChapterStep } from "@/lib/story/service";
import { notify } from "@/lib/notify";
import { discardRenderLeftovers } from "./render-leftovers";
import { rewriteLifeStories, settleRewrittenChapter, untouchedByRender } from "./life-rewrite";

vi.mock("@/lib/story/service", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/story/service")>()), writeChapterStep: vi.fn() }));
vi.mock("@/db", () => ({ db: vi.fn() }));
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

describe("liferewrite ép (!) tự xoá release + cache Actions của video", () => {
  function mockQueuedVideo(order: string[]) {
    const video = { id: 11, status: "queued", progress: { steps: { tts: { state: "done" } } }, assets: { long: "x" }, meta: null };
    const chapter = { id: 7, number: 3, content: "Bản cũ", summary: "", status: "approved", openingGate: null };
    vi.mocked(db).mockImplementation(() => ({
      select: () => ({ from: () => ({ innerJoin: () => ({ innerJoin: () => ({ where: async () => [{ video, chapter, series: { genre: "Chuyện đời" } }] }) }) }) }),
      insert: () => ({ values: () => ({ onConflictDoNothing: async () => undefined }) }),
      update: (table: unknown) => ({ set: (patch: Record<string, unknown>) => {
        if (table === videos && "assets" in patch) order.push("wipe-db");
        return { where: async () => undefined };
      } }),
    }) as never);
    vi.mocked(writeChapterStep).mockRejectedValue(new Error("dừng ở đây"));
  }

  it("force: xoá release/cache trước khi xoá tiến độ trong DB", async () => {
    const order: string[] = [];
    mockQueuedVideo(order);
    vi.mocked(discardRenderLeftovers).mockImplementationOnce(async () => { order.push("discard"); });
    await rewriteLifeStories(["!11"]);
    expect(discardRenderLeftovers).toHaveBeenCalledWith(11);
    expect(order).toEqual(["discard", "wipe-db"]);
  });

  it("không force: video đã dựng dở bị bỏ qua, không đụng release/cache", async () => {
    vi.mocked(discardRenderLeftovers).mockClear();
    mockQueuedVideo([]);
    await rewriteLifeStories(["11"]);
    expect(discardRenderLeftovers).not.toHaveBeenCalled();
  });
});
