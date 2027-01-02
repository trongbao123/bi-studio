import { beforeEach, describe, expect, it, vi } from "vitest";
import { episodeKey } from "./episode-files";
import { databaseDesk, trialDesk } from "./video-state";

const notify = vi.hoisted(() => vi.fn());
const stored = vi.hoisted(() => ({ rows: [] as unknown[] }));
const connection = vi.hoisted(() => {
  const query = (): unknown => {
    const proxy: unknown = new Proxy(() => proxy, {
      apply: () => proxy,
      get: (_target, property) => (property === "then" ? (resolve: (rows: unknown[]) => void) => resolve(stored.rows) : proxy),
    });

    return proxy;
  };

  return { select: query, update: query };
});

vi.mock("@/lib/notify", async (importOriginal) => ({ ...(await importOriginal<object>()), notify }));
vi.mock("@/db", () => ({ db: () => connection }));
vi.mock("@/db/transaction", () => ({ withReservedTransaction: (work: (reserved: unknown) => unknown) => work(connection) }));

const run = { videoId: 42, runUrl: "https://example.test/runs/1" };
const episode = {
  key: episodeKey("chữ"), durationSec: 3600, assets: { "thumbnail.jpg": 1, "long.mp4": 2 }, warnings: [],
  copy: { title: "Tập <một>", description: "Mô tả", tags: ["a"] },
};

describe("AC-8 AC-9 AC-10 [YC-2] databaseDesk nhắn chủ kênh", () => {
  beforeEach(() => {
    notify.mockReset().mockResolvedValue(true);
    stored.rows = [{ chapterId: 7, content: "chữ", status: "approved", title: "Tập <một>", id: 42 }];
  });

  it("ghi xong tập thì nhắn chờ duyệt kèm link", async () => {
    await databaseDesk(run).finish(episode);

    expect(notify).toHaveBeenCalledTimes(1);
    const [[text]] = notify.mock.calls;
    expect(text).toContain("Tập &lt;một&gt;");
    expect(text).toContain("chờ bạn duyệt");
    expect(text).toContain("/videos/42");
  });

  it("gửi tin hỏng thì bước vẫn xong", async () => {
    notify.mockRejectedValue(new Error("mạng đứt"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(databaseDesk(run).finish(episode)).resolves.toBeUndefined();
  });

  it("ghi hỏng thì không nhắn đã xong", async () => {
    stored.rows = [];

    await expect(databaseDesk(run).finish(episode)).rejects.toThrow();
    expect(notify).not.toHaveBeenCalled();
  });

  it.each([
    ["hàng không failed", { status: "awaiting_approval", runUrl: run.runUrl }],
    ["hàng failed của lượt chạy khác", { status: "failed", runUrl: "https://example.test/runs/0" }],
  ])("%s thì không nhắn hỏng", async (_label, state) => {
    stored.rows = [{ title: "Tập <một>", id: 42, ...state, meta: { runUrl: state.runUrl } }];

    await databaseDesk(run).announceFailure();

    expect(notify).not.toHaveBeenCalled();
  });

  it("báo hỏng thì nhắn kèm link", async () => {
    stored.rows = [{ title: "Tập <một>", id: 42, status: "failed", runUrl: run.runUrl, meta: { runUrl: run.runUrl } }];

    await databaseDesk(run).announceFailure();

    const [[text]] = notify.mock.calls;
    expect(text).toContain("dựng hỏng");
    expect(text).toContain("/videos/42");
  });

  it("fail trả false khi không ghi được hàng nào", async () => {
    stored.rows = [];

    await expect(databaseDesk(run).fail({ step: "Dựng video", reason: "máy dừng" })).resolves.toBe(false);
  });

  it("bản chạy thử không nhắn", async () => {
    await trialDesk("thu-a").announceFailure();

    expect(notify).not.toHaveBeenCalled();
  });
});
