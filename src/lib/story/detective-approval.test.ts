import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canResumeDetective, DETECTIVE_STALE_MINUTES } from "@/lib/detective/detective-story";
import { queueVideo } from "./videos";

const mocks = vi.hoisted(() => ({
  owner: { channel: "trinh-tham", genre: "Trinh thám" },
  existing: [] as Record<string, unknown>[],
  paused: vi.fn(), values: vi.fn(), returning: vi.fn(), set: vi.fn(), fetch: vi.fn(),
}));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: mocks.paused }));
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ innerJoin: () => ({ where: async () => [mocks.owner] }), where: async () => mocks.existing }) }),
    insert: () => ({ values: mocks.values }),
    update: () => ({ set: mocks.set }),
  }),
}));
vi.mock("@/db/transaction", async () => {
  const { db } = await import("@/db");

  return { withReservedTransaction: (work: (connection: unknown) => unknown) => work({ ...db(), execute: async () => [] }) };
});

const MINUTE_MS = 60_000;
const NOW = new Date("2026-12-30T00:00:00Z");
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * MINUTE_MS);
const video = (patch: Record<string, unknown>) => ({ id: 77, status: "failed", updatedAt: minutesAgo(1), uploadStatus: "none", youtubeVideoId: null, ...patch });
const approve = () => queueVideo(10, { ownerApproval: true });
const calledWorkflows = () => mocks.fetch.mock.calls.map(([url]) => String(url).split("/workflows/")[1]);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("GITHUB_ACTIONS", "");
  vi.stubEnv("GH_REPO", "test/repo");
  vi.stubEnv("GH_TOKEN", "fixture-token");
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.owner = { channel: "trinh-tham", genre: "Trinh thám" };
  mocks.existing = [];
  mocks.paused.mockReset().mockResolvedValue(false);
  mocks.fetch.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
  mocks.values.mockReset().mockReturnValue({ returning: async () => [{ id: 41 }] });
  // Lượt đầu là gỡ cờ viết lại (không có), lượt sau là xếp lại video hỏng.
  mocks.returning.mockReset().mockResolvedValueOnce([]).mockResolvedValue([{ id: 77 }]);
  mocks.set.mockReset().mockReturnValue({ where: () => ({ returning: mocks.returning }) });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("canResumeDetective", () => {
  it.each([
    [{ status: "failed" }, true],
    [{ status: "queued" }, true],
    [{ status: "rendering", updatedAt: minutesAgo(DETECTIVE_STALE_MINUTES + 1) }, true],
    [{ status: "rendering", updatedAt: minutesAgo(DETECTIVE_STALE_MINUTES - 1) }, false],
    [{ status: "ready" }, false],
    [{ status: "awaiting_approval" }, false],
    [{ status: "held" }, false],
    [{ status: "published" }, false],
    [{ status: "failed", uploadStatus: "uploading" }, false],
    [{ status: "failed", youtubeVideoId: "yt1" }, false],
  ])("%o → %s", (patch, expected) => {
    expect(canResumeDetective(video(patch) as unknown as Parameters<typeof canResumeDetective>[0], NOW)).toBe(expected);
  });
});

describe("duyệt chương trinh thám", () => {
  it("AC-1: tạo một video và chỉ gọi detective.yml", async () => {
    expect(await approve()).toBe(41);
    expect(mocks.values).toHaveBeenCalledTimes(1);
    expect(calledWorkflows()).toEqual(["detective.yml/dispatches"]);
    expect(JSON.parse(mocks.fetch.mock.calls[0][1].body)).toEqual({ ref: "main", inputs: { video_id: "41" } });
  });

  it("AC-5: video hỏng được xếp lại đúng hàng cũ rồi chạy tiếp", async () => {
    mocks.existing = [video({})];

    expect(await approve()).toBe(77);
    expect(mocks.values).not.toHaveBeenCalled();
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({ status: "queued", error: null }));
    expect(calledWorkflows()).toEqual(["detective.yml/dispatches"]);
  });

  it("video đã chờ duyệt thì không gọi, không đổi", async () => {
    mocks.existing = [video({ status: "awaiting_approval" })];

    expect(await approve()).toBe(77);
    expect(mocks.set).not.toHaveBeenCalledWith(expect.objectContaining({ error: null }));
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("máy vừa nhận video giữa chừng thì không gọi thêm lượt", async () => {
    mocks.existing = [video({ status: "queued" })];
    mocks.returning.mockReset().mockResolvedValue([]);

    await approve();

    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["AI tạm ngưng", () => mocks.paused.mockResolvedValue(true)],
    ["thiếu token", () => vi.stubEnv("GH_TOKEN", "")],
    ["GitHub từ chối", () => mocks.fetch.mockImplementation(async () => new Response("hỏng", { status: 500 }))],
  ])("%s thì báo chưa gọi được máy dựng", async (_, arrange) => {
    arrange();

    await expect(approve()).rejects.toThrow("chưa gọi được máy dựng");
  });

  it("chương bóng đá không gọi gì", async () => {
    mocks.owner = { channel: "bong-da", genre: "Bóng đá" };
    mocks.existing = [video({})];

    expect(await approve()).toBe(77);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
