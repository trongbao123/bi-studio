import { beforeEach, describe, expect, it, vi } from "vitest";
import { compileSeries, compileState } from "./compile";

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

  it("AC-8: một tập chuyện thật xen giữa thì cả lô không gộp, máy hằng ngày cũng không thấy lô nào", async () => {
    const mixed = batchOf({});
    mixed[2] = readyRow(3, { trueLife: { key: "a", sources: [] } });
    mocks.rows = mixed;

    const state = await compileState({ id: 1, episodeChapters: 0 } as Parameters<typeof compileState>[0]);
    await compileSeries(1);

    expect(state.batch).toBeNull();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("AC-8: chế độ tập không lấy chuyện thật, vẫn lấy đủ chương thường", async () => {
    const owner = { id: 1, episodeChapters: 5 } as Parameters<typeof compileState>[0];
    mocks.rows = batchOf({ trueLife: { key: "a", sources: [] } });
    const marked = await compileState(owner);
    mocks.rows = batchOf({});
    const plain = await compileState(owner);

    expect(marked.batch).toBeNull();
    expect(plain.batch).toHaveLength(5);
  });

  it("AC-8: chương duyệt lại có hai video đều mang dấu thì không video nào vào lô", async () => {
    const marked = readyRow(3, { trueLife: { key: "a", sources: [] } });
    const others = batchOf({}).filter((row) => row.number !== 3);
    mocks.rows = [...others, marked, { ...marked, id: 30 }];

    const state = await compileState({ id: 1, episodeChapters: 0 } as Parameters<typeof compileState>[0]);

    expect(state.batch).toBeNull();
  });

  it("AC-8: lô không có tập chuyện thật vẫn gộp như cũ", async () => {
    mocks.rows = batchOf({});

    await expect(compileSeries(1)).rejects.toThrow("đã chèn dòng giữ chỗ");
  });
});
