import { beforeEach, describe, expect, it, vi } from "vitest";
import { compileSeries } from "./compile";

const mocks = vi.hoisted(() => ({ insert: vi.fn(), rows: [] as unknown[] }));

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({
      from: () => ({
        where: async () => [{ id: 1, title: "Chuyện đời", episodeChapters: 0 }],
        innerJoin: () => ({ where: async () => mocks.rows }),
      }),
    }),
    insert: mocks.insert,
  }),
}));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: async () => false }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: async () => undefined }));

const readyRow = (number: number, meta: object) => ({
  id: number,
  publishAt: null,
  youtubeVideoId: null,
  youtubeUrl: null,
  status: "ready",
  assets: { "long.mp4": number },
  meta,
  updatedAt: new Date(),
  chapterId: number,
  number,
  title: `Tập ${number}`,
  summary: "Tóm tắt",
});

const batchOf = (meta: object) => [1, 2, 3, 4, 5].map((number) => readyRow(number, meta));

beforeEach(() => {
  mocks.insert.mockReset();
  mocks.insert.mockImplementation(() => {
    throw new Error("đã chèn dòng giữ chỗ");
  });
});

describe("gộp tập và chuyện đời có thật", () => {
  it("AC-8: lô có tập chuyện thật thì từ chối, không chèn dòng giữ chỗ", async () => {
    mocks.rows = batchOf({ trueLife: { key: "a", sources: [] } });

    await compileSeries(1);

    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("AC-8: lô không có tập chuyện thật vẫn gộp như cũ", async () => {
    mocks.rows = batchOf({});

    await expect(compileSeries(1)).rejects.toThrow("đã chèn dòng giữ chỗ");
  });
});
