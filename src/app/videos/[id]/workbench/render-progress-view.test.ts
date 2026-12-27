import { describe, expect, it } from "vitest";
import type { VideoProgress } from "@/lib/flow/progress";
import { WEB_ARTIST_PENDING_MESSAGE } from "@/lib/web-artist/constants/web-artist.constant";
import { describeRenderProgress, showsRenderProgress } from "./render-progress-view";

const NOW = new Date("2026-12-27T07:32:20Z");

function step(state: "run" | "done" | "error", startedAt: string, finishedAt?: string) {
  return { state, startedAt, finishedAt, log: [] };
}

/** 48 đoạn: 11 đoạn đã xong có clip, đoạn 12 đang ở `twelfth`. */
function sections(twelfth: "run" | "error"): VideoProgress["sections"] {
  const items = Array.from({ length: 12 }, (_, i) => ({
    i, start: i * 114, end: (i + 1) * 114, state: i < 11 ? "done" : twelfth, startedAt: "2026-12-27T07:00:00Z",
    ...(i < 11 ? { finishedAt: "2026-12-27T07:02:00Z", file: `preview-${String(i + 1).padStart(2, "0")}.mp4`, assetId: 100 + i } : {}),
  }));

  return { total: 48, items } as VideoProgress["sections"];
}

const composing = {
  narrationSeconds: 5472,
  steps: {
    agent: step("done", "2026-12-27T06:00:00Z", "2026-12-27T06:40:00Z"),
    tts: step("done", "2026-12-27T06:19:00Z", "2026-12-27T06:45:00Z"),
    images: step("done", "2026-12-27T06:45:00Z", "2026-12-27T06:48:00Z"),
    video: { ...step("run", "2026-12-27T07:07:00Z"), log: [{ at: "2026-12-27T07:31:00Z", text: "Xong đoạn 11 (2 phút 4 giây)" }] },
  },
  sections: sections("run"),
} as VideoProgress;

const waiting = {
  steps: { agent: step("run", "2026-12-27T05:54:00Z"), tts: step("done", "2026-12-27T06:13:00Z", "2026-12-27T06:40:00Z"), images: step("run", "2026-12-27T06:40:00Z") },
} as unknown as VideoProgress;

function source(overrides: Partial<Parameters<typeof describeRenderProgress>[0]> = {}): Parameters<typeof describeRenderProgress>[0] {
  return {
    videoId: 7, status: "rendering", updatedAt: "2026-12-27T07:32:00Z", now: NOW, progress: composing, assets: {}, webImages: [],
    approval: { approvedAt: null, isSuperseded: false }, failureText: null, holdReason: null, ...overrides,
  };
}

const textOf = (value: unknown) => JSON.stringify(value);

describe("showsRenderProgress", () => {
  const gate = (status: string, overrides: { isRadio?: boolean; hasArtQueue?: boolean; hasExport?: boolean } = {}) =>
    showsRenderProgress({ status, isRadio: true, hasArtQueue: false, hasExport: false, ...overrides });

  it("AC-7 [YC-1] đang dựng hoặc có hàng vẽ thì hiện kể cả còn bản cũ", () => {
    expect(gate("rendering", { hasExport: true })).toBe(true);
    expect(gate("queued", { hasArtQueue: true, hasExport: true })).toBe(true);
  });

  it("AC-7 [YC-1] dựng lỗi chỉ hiện khi không còn bản cũ xem được", () => {
    expect(gate("failed")).toBe(true);
    expect(gate("failed", { hasExport: true })).toBe(false);
  });

  it("AC-7 [YC-1] chưa tới lượt, trạng thái khác hoặc không phải radio thì giữ như cũ", () => {
    expect(gate("queued")).toBe(false);
    expect(gate("held")).toBe(false);
    expect(gate("rendering", { isRadio: false })).toBe(false);
  });
});

describe("describeRenderProgress", () => {
  it("AC-8 [YC-1] đang ghép: dòng lớn, 48 ô, clip mang id asset, log và thời gian đo được", () => {
    const view = describeRenderProgress(source());

    expect(view.headline).toBe("Đang ghép đoạn 12/48");
    expect(view.chipText).toBe("Đang ghép video");
    expect(view.cells).toHaveLength(48);
    expect(view.cells[0].url).toBe("/api/videos/7/preview-01.mp4?v=100");
    expect(view.cells[11].url).toBeNull();
    expect(view.cells[47].url).toBeNull();
    expect(view.log.map(entry => entry.text)).toContain("Xong đoạn 11 (2 phút 4 giây)");
    expect(view.steps.find(item => item.label === "Đọc giọng")?.durationText).toBe("26 phút");
  });

  it("AC-10 [YC-1] chờ vẽ ảnh: chip, dòng lớn, Viết truyện đã xong", () => {
    const view = describeRenderProgress(source({ status: "queued", progress: waiting, webImages: [{ file: "radio-narrator-ab12.jpg", status: "pending" }] as never }));

    expect(view.chipText).toBe("Đang chờ bạn");
    expect(view.headline).toBe("Chờ vẽ ảnh 0/1, cần bạn mở Chrome");
    expect(view.steps.find(item => item.label === "Viết truyện")).toMatchObject({ state: "done", durationText: "19 phút" });
  });

  it("AC-11 [YC-1] thời lượng lấy từ lượt này; không có số đo thì null", () => {
    expect(describeRenderProgress(source()).narrationSeconds).toBe(5472);
    const bare = describeRenderProgress(source({ progress: waiting }));
    expect(bare.narrationSeconds).toBeNull();
  });

  it("AC-12 [YC-1] chân dung và nền thumbnail cùng lượt chờ: đếm theo hàng vẽ thật", () => {
    const webImages = [
      { file: "radio-narrator-ab12.jpg", status: "done", assetId: 3 },
      ...["a", "b", "c"].map(id => ({ file: `thumb-${id}-ab12-src.jpg`, status: "pending" })),
    ] as never;
    const view = describeRenderProgress(source({ status: "queued", progress: waiting, webImages }));

    expect(view.headline).toBe("Chờ vẽ ảnh 1/4, cần bạn mở Chrome");
    expect(view.images).toHaveLength(4);
    expect(textOf(view)).not.toContain("Vẽ sau khi ghép xong");
  });

  it("AC-12 [YC-1] nền thumbnail đã vẽ xong vẫn xem được, chỉ ẩn khi chủ kênh đã duyệt thumbnail", () => {
    const webImages = ["a", "b"].map((id, index) => ({ file: `thumb-${id}-ab12-src.jpg`, status: "done", assetId: index + 5 })) as never;
    const approval = { approvedAt: "2026-12-20T00:00:00Z", isSuperseded: false };
    const assets = { "thumbnail.jpg": 9 };

    expect(describeRenderProgress(source({ webImages })).images.map(image => image.url)).toEqual([
      "/api/videos/7/thumb-a-ab12-src.jpg?v=5", "/api/videos/7/thumb-b-ab12-src.jpg?v=6",
    ]);
    expect(describeRenderProgress(source({ webImages, approval, assets })).images).toEqual([]);
    expect(describeRenderProgress(source({ webImages, approval: { ...approval, isSuperseded: true }, assets })).images).toHaveLength(2);
  });

  it("AC-13 [YC-1] lượt cũ không có sections vẫn có bước, ảnh và câu giải thích", () => {
    const steps = { ...composing.steps, video: step("done", "2026-12-27T07:07:00Z", "2026-12-27T07:30:00Z") };
    const progress = { steps };
    const view = describeRenderProgress(source({ progress, assets: { "radio-narrator-ab12.png": 4 } }));

    expect(view.missingSectionsNote).toBe("Lượt dựng này chưa ghi từng đoạn");
    expect(view.cells).toEqual([]);
    expect(view.steps).toHaveLength(6);
    expect(textOf(view.images)).toContain("/api/videos/7/radio-narrator-ab12.png?v=4");
  });

  it("AC-14 [YC-1] máy im quá ngưỡng thì báo, còn mới thì không", () => {
    expect(describeRenderProgress(source()).idleText).toBeNull();
    expect(describeRenderProgress(source({ now: new Date("2026-12-27T08:10:00Z") })).idleText).toBe("Máy im lặng từ 14:32");
  });

  it("AC-15 [YC-1] dựng lỗi: chip, đoạn dừng, lý do, đoạn xong vẫn xem được", () => {
    const view = describeRenderProgress(source({ status: "failed", progress: { ...composing, sections: sections("run") }, failureText: "Máy hết bộ nhớ." }));

    expect(view.chipText).toBe("Dựng lỗi");
    expect(view.headline).toBe("Dựng dừng ở đoạn 12/48");
    expect(view.failureText).toBe("Máy hết bộ nhớ.");
    expect(view.cells[11].state).toBe("error");
    expect(view.cells.filter(cell => cell.url)).toHaveLength(11);
  });

  const headlineOf = (progress: unknown) => describeRenderProgress(source({ progress: progress as VideoProgress })).headline;
  const done = step("done", "2026-12-27T06:00:00Z", "2026-12-27T06:10:00Z");
  const running = step("run", "2026-12-27T06:10:00Z");

  it("AC-21 [YC-1] dòng lớn theo pha trước khi ghép", () => {
    expect(headlineOf({ steps: { agent: running } })).toBe("Đang chuẩn bị đọc giọng");
    expect(headlineOf({ steps: { agent: running, tts: running } })).toBe("Đang đọc giọng");
    expect(headlineOf({ steps: { tts: done, images: running } })).toBe("Đang vẽ ảnh");
    expect(headlineOf({ narrationSeconds: 9, steps: { tts: done, images: done, video: step("run", "2026-12-27T07:28:00Z") } })).toBe("Đang chuẩn bị ghép");
  });

  it("AC-13 [YC-1] lượt mới chưa có đoạn không bị gọi là lượt cũ", () => {
    for (const progress of [
      { narrationSeconds: 9, steps: { video: running } },
      { narrationSeconds: 9, steps: { video: step("error", "2026-12-27T07:00:00Z") } },
      { steps: { video: running } },
    ]) {
      expect(describeRenderProgress(source({ progress: progress as unknown as VideoProgress })).missingSectionsNote).toBeNull();
    }
  });

  it("AC-21 [YC-1] đã ghép đủ đoạn thì báo đang nối và kiểm tra", () => {
    const item = { i: 0, start: 0, end: 114, state: "done", startedAt: "2026-12-27T07:00:00Z" };

    expect(headlineOf({ ...composing, sections: { total: 1, items: [item] } })).toBe("Đã ghép đủ 1/1, đang nối và kiểm tra");
  });

  it("AC-23 [YC-1] hàng vẽ đã đủ mà còn queued thì chờ máy, không nói mở Chrome", () => {
    const webImages = [{ file: "radio-narrator-ab12.jpg", status: "done", assetId: 3 }] as never;
    const view = describeRenderProgress(source({ status: "queued", progress: waiting, webImages }));

    expect(view.headline).toBe("Đã vẽ xong, chờ máy nhận việc");
    expect(view.chipText).not.toBe("Đang chờ bạn");
    expect(textOf(view)).not.toContain("mở Chrome");
  });

  it("AC-23 [YC-1] không có hàng vẽ web thì không nói mở Chrome", () => {
    expect(textOf(describeRenderProgress(source({ progress: { steps: { tts: done, images: running } } as unknown as VideoProgress })))).not.toContain("Chrome");
  });

  it("AC-21 [YC-1] bước ảnh còn run khi đã ghép thì vẫn báo đang ghép, thời gian vẽ dừng ở mốc ghép", () => {
    const steps = { ...composing.steps, images: step("run", "2026-12-27T07:04:00Z") };
    const view = describeRenderProgress(source({ progress: { ...composing, steps } as VideoProgress }));

    expect(view.headline).toBe("Đang ghép đoạn 12/48");
    expect(view.steps.find(item => item.label === "Vẽ ảnh")).toMatchObject({ state: "done", durationText: "3 phút" });
  });

  it("AC-21 [YC-1] còn viết truyện mà đã vẽ thì báo đang vẽ, Viết truyện xong", () => {
    const view = describeRenderProgress(source({ progress: { steps: { agent: running, images: running } } as unknown as VideoProgress }));

    expect(view.headline).toBe("Đang vẽ ảnh");
    expect(view.steps.find(item => item.label === "Viết truyện")?.state).toBe("done");
  });

  it("AC-23 [YC-1] vẽ đủ mà video về hàng đợi vì lỗi thì nêu lý do, không lặp lời nhắc mở Chrome", () => {
    const webImages = [{ file: "radio-narrator-ab12.jpg", status: "done", assetId: 3 }] as never;
    const queued = { status: "queued", progress: waiting, webImages };

    expect(describeRenderProgress(source({ ...queued, holdReason: "Hết lượt AI, chờ lượt sau." })).holdReason).toBe("Hết lượt AI, chờ lượt sau.");
    expect(describeRenderProgress(source({ ...queued, holdReason: `${WEB_ARTIST_PENDING_MESSAGE}: 1 ảnh.` })).holdReason).toBeNull();
  });

  it("AC-21 [YC-1] ghép quá 10 phút mà chưa ghi đoạn nào thì nói rõ, không còn là chuẩn bị ghép", () => {
    const stepsSince = (startedAt: string) => ({ steps: { tts: done, images: done, video: step("run", startedAt) } }) as unknown as VideoProgress;
    const late = describeRenderProgress(source({ progress: stepsSince("2026-12-27T07:07:00Z") }));

    expect(late.headline).toBe("Đang ghép video, lượt này chưa ghi từng đoạn");
    expect(late.isUnrecordedRun).toBe(true);
    expect(describeRenderProgress(source({ progress: stepsSince("2026-12-27T07:28:00Z") })).headline).toBe("Đang chuẩn bị ghép");
  });

  it("AC-13 [YC-1] lượt mới chuẩn bị ghép quá 10 phút vẫn không bị gọi là chưa ghi từng đoạn", () => {
    const progress = { narrationSeconds: 8580, steps: { tts: done, images: done, video: step("run", "2026-12-27T07:07:00Z") } } as unknown as VideoProgress;
    const view = describeRenderProgress(source({ progress }));

    expect(view.headline).toBe("Đang chuẩn bị ghép");
    expect(view.isUnrecordedRun).toBe(false);
  });

  it("AC-8 [YC-1] không còn hàng vẽ thì chỉ lấy chân dung mới nhất", () => {
    const view = describeRenderProgress(source({ assets: { "radio-narrator-old1.png": 4, "radio-narrator-new2.png": 9 } }));

    expect(view.images.map(image => image.key)).toEqual(["radio-narrator-new2.png"]);
  });

  it("AC-12 [YC-1] không còn nền phải vẽ thì không hiện mục nền thumbnail", () => {
    const approval = { approvedAt: "2026-12-20T00:00:00Z", isSuperseded: false };
    const view = describeRenderProgress(source({ approval, assets: { "thumbnail.jpg": 9, "thumb-a.jpg": 3, "radio-narrator-ab12.png": 4 } }));

    expect(view.images.map(image => image.key)).toEqual(["radio-narrator-ab12.png"]);
  });
});
