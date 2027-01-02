import { beforeEach, describe, expect, it, vi } from "vitest";
import { settleRenderPublications } from "./render-publication";

const mocks = vi.hoisted(() => ({ queue: [] as unknown[][], upload: vi.fn() }));

vi.mock("@/db", () => ({ db: vi.fn() }));
vi.mock("@/db/transaction", () => ({
  withReservedTransaction: async (work: (tx: unknown) => Promise<unknown>) => {
    const rows = mocks.queue.shift() ?? [];
    const chain = { innerJoin: () => chain, where: () => chain, orderBy: () => chain, for: async () => rows };
    const tx = { select: () => ({ from: () => chain }), update: () => ({ set: () => ({ where: async () => undefined }) }) };

    return work(tx);
  },
}));
vi.mock("./render-dispatch", () => ({ lockRenderCapacity: async () => undefined, planRenderPublishSlots: () => new Map([[5, new Date("2027-02-01T00:00:00Z")]]) }));
vi.mock("./schedule", () => ({ readChannelCalendar: async () => ({ taken: [] }) }));

const readyRow = (meta: object) => ({
  id: 5,
  status: "ready",
  publishAt: null,
  meta: { renderAutoPublishAsset: 9, ...meta },
  manualPublication: false,
  uploadStatus: "none",
  assets: { "long.mp4": 9 },
  autoPublish: true,
});

beforeEach(() => {
  mocks.upload.mockReset();
});

describe("tự đăng sau khi dựng", () => {
  it("AC-8: tập chuyện đời có thật chờ chủ kênh đăng tay", async () => {
    mocks.queue = [[readyRow({ trueLife: { key: "a", sources: [] } })]];

    await settleRenderPublications("life", { id: 5, upload: mocks.upload });

    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("AC-8: tập khác của kênh tự đăng như cũ", async () => {
    mocks.queue = [[readyRow({})]];

    await settleRenderPublications("life", { id: 5, upload: mocks.upload });

    expect(mocks.upload).toHaveBeenCalledOnce();
  });
});
