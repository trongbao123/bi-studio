import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StoryboardSegment } from "@/lib/storyboard/storyboard.types";

const VIDEO_ID = 7;
const RELEASE_ID = 900;
const SOURCE_ASSET_ID = 55;
const SPRITE_ASSET_ID = 66;
const FRAME_WIDTH = 320;

const { ffmpegCalls, updates, updateReturn, uploadAsset, ffmpegFailure, selectRows } = vi.hoisted(() => ({
  selectRows: { current: [] as unknown[] },
  ffmpegCalls: [] as string[][],
  updates: [] as { set: { meta?: unknown; assets?: unknown }; where: unknown }[],
  updateReturn: { rows: [{ id: 7 }] as { id: number }[] },
  uploadAsset: vi.fn(),
  ffmpegFailure: { error: null as Error | null },
}));

vi.mock("./ffmpeg", () => ({
  ffmpeg: async (args: string[]) => {
    ffmpegCalls.push(args);
    if (ffmpegFailure.error) throw ffmpegFailure.error;
  },
}));
vi.mock("./release", () => ({ uploadAsset, ensureRelease: async () => 900, downloadReleaseAsset: async () => undefined }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: async () => undefined }));
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ where: async () => selectRows.current }) }),
    update: () => ({
      set: (set: { meta?: unknown; assets?: unknown }) => ({
        where: (where: unknown) => ({ returning: async () => (updates.push({ set, where }), updateReturn.rows) }),
      }),
    }),
  }),
}));

import { buildManualStoryboard, buildStoryboard, parseStoryboardArg, segmentsFromStored, storyboardForVideo } from "./storyboard";

const segments: StoryboardSegment[] = [
  { i: 0, start: 0, end: 10, text: "một" },
  { i: 1, start: 10, end: 20, text: "hai" },
  { i: 2, start: 20, end: 30, text: "ba" },
];

const baseInput = { videoId: VIDEO_ID, releaseId: RELEASE_ID, videoFile: "long.mp4", sourceAssetId: SOURCE_ASSET_ID, segments, dir: "tmp-dir" };

beforeEach(() => {
  ffmpegCalls.length = 0;
  updates.length = 0;
  updateReturn.rows = [{ id: VIDEO_ID }];
  ffmpegFailure.error = null;
  uploadAsset.mockReset();
  uploadAsset.mockResolvedValue(SPRITE_ASSET_ID);
});

describe("buildStoryboard", () => {
  it("cắt đúng một khung giữa mỗi đoạn rồi ghép lưới một lần", async () => {
    const index = await buildStoryboard(baseInput);

    const grid = ffmpegCalls.filter((args) => args.some((arg) => arg.includes("tile=")));
    const cuts = ffmpegCalls.filter((args) => args.includes("-ss"));
    expect(cuts).toHaveLength(segments.length);
    expect(grid).toHaveLength(1);
    expect(cuts.map((args) => args[args.indexOf("-ss") + 1])).toEqual(["5", "15", "25"]);
    expect(grid[0].join(" ")).toContain("tile=10x1");
    expect(index).toMatchObject({ v: 1, sourceAssetId: SOURCE_ASSET_ID, spriteAssetId: SPRITE_ASSET_ID, cols: 10, cellW: FRAME_WIDTH, segments });
  });

  it("nhiều hơn 10 đoạn thì tăng số hàng của lưới", async () => {
    const many = Array.from({ length: 23 }, (_, i): StoryboardSegment => ({ i, start: i * 4, end: i * 4 + 4, text: "" }));
    await buildStoryboard({ ...baseInput, segments: many });

    const grid = ffmpegCalls.find((args) => args.some((arg) => arg.includes("tile=")));
    expect(grid?.join(" ")).toContain("tile=10x3");
  });

  it("upload ảnh lưới tên storyboard.jpg", async () => {
    await buildStoryboard(baseInput);

    expect(uploadAsset).toHaveBeenCalledWith(VIDEO_ID, RELEASE_ID, expect.stringContaining("storyboard.jpg"), "storyboard.jpg");
  });

  it("ghi meta.storyboard có điều kiện đúng asset long.mp4 đã cắt", async () => {
    await buildStoryboard(baseInput);

    expect(updates).toHaveLength(1);
    const { sql, params } = new PgDialect().sqlToQuery(updates[0].where as Parameters<PgDialect["sqlToQuery"]>[0]);
    expect(sql).toContain("long.mp4");
    expect(params).toContain(String(SOURCE_ASSET_ID));
    expect(params).toContain(VIDEO_ID);
  });

  it("bản dài đã đổi giữa chừng (không dòng nào được ghi) thì trả null", async () => {
    updateReturn.rows = [];

    expect(await buildStoryboard(baseInput)).toBeNull();
  });

  it("upload lỗi thì trả null, không ném, không ghi meta", async () => {
    uploadAsset.mockRejectedValue(new Error("422"));

    await expect(buildStoryboard(baseInput)).resolves.toBeNull();
    expect(updates).toHaveLength(0);
  });

  it("ffmpeg lỗi thì trả null, không ném", async () => {
    ffmpegFailure.error = new Error("ffmpeg hỏng");

    await expect(buildStoryboard(baseInput)).resolves.toBeNull();
  });

  it("không có release hoặc không có đoạn nào thì trả null và không gọi ffmpeg", async () => {
    expect(await buildStoryboard({ ...baseInput, releaseId: null })).toBeNull();
    expect(await buildStoryboard({ ...baseInput, segments: [] })).toBeNull();
    expect(ffmpegCalls).toHaveLength(0);
  });

  it("upload không trả asset id (chạy ngoài GitHub Actions) thì trả null", async () => {
    uploadAsset.mockResolvedValue(undefined);

    expect(await buildStoryboard(baseInput)).toBeNull();
    expect(updates).toHaveLength(0);
  });
});

describe("parseStoryboardArg", () => {
  it("đọc mã video từ storyboard:<id>", () => {
    expect(parseStoryboardArg("storyboard:123")).toBe(123);
  });

  it("ném lỗi khi thiếu hoặc sai mã", () => {
    expect(() => parseStoryboardArg("storyboard:")).toThrow();
    expect(() => parseStoryboardArg("storyboard:abc")).toThrow();
    expect(() => parseStoryboardArg("storyboard:0")).toThrow();
  });
});

describe("segmentsFromStored", () => {
  const cues = [{ start: 0, end: 4, text: "xin chào" }, { start: 6, end: 9, text: "tạm biệt" }];

  it("radio: mốc radioTimeline + lời đọc exportCaptions khớp asset", () => {
    const meta = {
      radioTimeline: { assetId: 5, segments: [{ start: 0, end: 5 }, { start: 5, end: 10 }] },
      exportCaptions: { assetId: 5, cues },
    } as unknown as Parameters<typeof segmentsFromStored>[0]["meta"];

    const result = segmentsFromStored({ longAssetId: 5, meta, scenes: [] });

    expect(result.map(({ start, end, text }) => [start, end, text])).toEqual([[0, 5, "xin chào"], [5, 10, "tạm biệt"]]);
  });

  it("radio lệch asset thì bỏ mốc cũ, chuyển sang cảnh", () => {
    const meta = { radioTimeline: { assetId: 4, segments: [{ start: 0, end: 5 }] } } as unknown as Parameters<typeof segmentsFromStored>[0]["meta"];

    const result = segmentsFromStored({ longAssetId: 5, meta, scenes: [{ start: 0, end: 7, text: "cảnh" }] });

    expect(result).toEqual([{ i: 0, start: 0, end: 7, text: "cảnh" }]);
  });

  it("không có dữ liệu thời gian nào thì mảng rỗng", () => {
    expect(segmentsFromStored({ longAssetId: 5, meta: null, scenes: [] })).toEqual([]);
  });
});

describe("segmentsFromStored — radio thiếu exportCaptions", () => {
  it("lấy chữ từ cảnh đã lưu khi radioTimeline khớp nhưng không có lời đọc", () => {
    const meta = { radioTimeline: { assetId: 5, segments: [{ start: 0, end: 5 }, { start: 5, end: 10 }] } } as unknown as Parameters<typeof segmentsFromStored>[0]["meta"];
    const scenes = [{ start: 0, end: 5, text: "cảnh một" }, { start: 5, end: 10, text: "cảnh hai" }];

    const result = segmentsFromStored({ longAssetId: 5, meta, scenes });

    expect(result.map(({ start, end, text }) => [start, end, text])).toEqual([[0, 5, "cảnh một"], [5, 10, "cảnh hai"]]);
  });
});

describe("buildManualStoryboard", () => {
  const manualInput = { videoId: VIDEO_ID, releaseId: RELEASE_ID, videoFile: "long.mp4", sourceAssetId: SOURCE_ASSET_ID, cues: [{ start: 0, end: 5, text: "x" }], bounds: [{ start: 0, end: 5 }] };

  it("video lịch sử thì không dựng, không gọi ffmpeg", async () => {
    expect(await buildManualStoryboard({ ...manualInput, isLifeStory: false })).toBeNull();
    expect(ffmpegCalls).toHaveLength(0);
  });

  it("video chuyện đời thì dựng ảnh lưới", async () => {
    const index = await buildManualStoryboard({ ...manualInput, isLifeStory: true });

    expect(index?.spriteAssetId).toBe(SPRITE_ASSET_ID);
  });

  it("đầu vào hỏng cũng không ném", async () => {
    await expect(buildManualStoryboard({ ...manualInput, isLifeStory: true, cues: null as never })).resolves.toBeNull();
  });
});

describe("storyboardForVideo — chữ rỗng hoàn toàn", () => {
  it("ném lỗi rõ ràng thay vì chỉ cảnh báo", async () => {
    selectRows.current = [{ assets: { "long.mp4": 5 }, progress: { steps: {} }, meta: { radioTimeline: { assetId: 5, segments: [{ start: 0, end: 5 }] } } }];

    await expect(storyboardForVideo(VIDEO_ID)).rejects.toThrow(/lời đọc/);
    expect(ffmpegCalls).toHaveLength(0);
  });
});

describe("storyboardForVideo — không sinh được ảnh lưới", () => {
  it("ném lỗi để job đỏ khi không dựng được chỉ mục", async () => {
    selectRows.current = [{ assets: { "long.mp4": 5 }, progress: { steps: {}, scenes: { long: [{ start: 0, end: 5, text: "xin chào" }], short: [] } }, meta: null }];
    ffmpegFailure.error = new Error("ffmpeg chết");

    await expect(storyboardForVideo(VIDEO_ID)).rejects.toThrow(/không tạo được/);
  });
});
