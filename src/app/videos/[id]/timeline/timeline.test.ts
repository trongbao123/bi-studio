import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { VideoProgress } from "@/lib/flow/progress";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import type { StoryboardIndex } from "@/lib/storyboard/storyboard.types";
import { OwnerActionKind } from "../enums/OwnerActionKind.enum";
import { OwnerTone } from "../enums/OwnerTone.enum";
import type { OwnerBox } from "../video-detail";
import { OwnerBoxView } from "../owner-box";
import { pipelineRefreshMs, runningFraction, runningLine, stepStrip } from "./step-strip";
import { playFromSegmentStart } from "./segment-panel";
import { TimelineView, type TimelineViewProps } from "./timeline-view";
import { buildTimelineModel, collectSegmentNotes } from "./timeline-data";
import { LIVE_REFRESH_MS, LIVE_SLOW_REFRESH_MS, startLiveRefresh } from "./use-live-progress";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/studio/actions", () => ({ approveVideo: vi.fn(), returnVideo: vi.fn(), returnVideoWithNotes: vi.fn() }));
vi.mock("@/app/actions", () => ({ rerenderAction: vi.fn(), retryPublishAction: vi.fn() }));

const LONG_ASSET_ID = 501;
const SPRITE_ASSET_ID = 777;

/**
 * Tiến độ mẫu: các bước truyền vào, mỗi bước có log rỗng.
 * @param steps - trạng thái từng bước
 * @returns tiến độ
 */
function progressOf(steps: VideoProgress["steps"]): VideoProgress {
  return { steps };
}

/**
 * Tiến độ mẫu khi đang đọc giọng đoạn 168/272, ảnh và truyện đã xong.
 * @returns tiến độ
 */
function ttsRunning(): VideoProgress {
  return progressOf({
    agent: { state: "done", log: [] },
    images: { state: "done", log: [] },
    tts: { state: "run", long: { done: 168, total: 272 }, log: [] },
  });
}

/**
 * Chỉ mục storyboard mẫu gắn với `long.mp4` số 501, ba đoạn.
 * @param patch - trường cần đổi
 * @returns chỉ mục
 */
function indexOf(patch: Partial<StoryboardIndex>): StoryboardIndex {
  const segments = [
    { i: 0, start: 0, end: 20, text: "Bà Lài ngồi lặng sau vách tôn." },
    { i: 1, start: 20, end: 41, text: "Con dâu gọi điện chốt đơn." },
    { i: 2, start: 41, end: 70, text: "Má ráng gói cho xong đủ chục đòn." },
  ];

  return { v: 1, sourceAssetId: LONG_ASSET_ID, spriteAssetId: SPRITE_ASSET_ID, cols: 10, cellW: 320, cellH: 180, segments, ...patch };
}

/** Hộp việc mẫu cho trang đã dựng xong. */
const OWNER_BOX: OwnerBox = {
  tone: OwnerTone.Waiting, badge: "Chờ bạn", heading: "Video đã dựng xong", body: "Xem rồi duyệt.",
  primary: { kind: OwnerActionKind.Approve, label: "Duyệt và đăng", href: null, lockedReason: null }, secondary: null, canReturn: true,
};

/**
 * Props mẫu của trang: video đã dựng, có chỉ mục khớp.
 * @param patch - trường cần đổi
 * @returns props
 */
function viewProps(patch: Partial<TimelineViewProps>): TimelineViewProps {
  const model = buildTimelineModel({ videoId: 10100, index: indexOf({}), longAssetId: LONG_ASSET_ID, progress: progressOf({}) });

  return {
    videoId: 10100, steps: stepStrip(progressOf({}), "awaiting_approval"), runningLine: null, runningFraction: null, refreshMs: null, model,
    player: { src: `/api/videos/10100/long.mp4?v=${LONG_ASSET_ID}`, poster: undefined, markers: [] }, emptyPlayerText: "Chưa dựng xong.",
    box: OWNER_BOX, assetId: LONG_ASSET_ID, ...patch,
  };
}

/**
 * HTML của trang dòng thời gian.
 * @param patch - props cần đổi
 * @returns markup
 */
function htmlOf(patch: Partial<TimelineViewProps>): string {
  return renderToStaticMarkup(createElement(TimelineView, viewProps(patch)));
}

describe("stepStrip", () => {
  it("đang đọc giọng: bước 1-2 xong, bước 3 chạy, bước 4-6 chờ, đủ 6 nhãn", () => {
    const steps = stepStrip(ttsRunning(), "rendering");
    expect(steps.map((step) => step.label)).toEqual(["Viết truyện", "Vẽ ảnh", "Đọc giọng", "Ghép video", "Kiểm tra", "Duyệt & đăng"]);
    expect(steps.map((step) => step.state)).toEqual(["done", "done", "run", "wait", "wait", "wait"]);
  });

  it("chờ duyệt: 4 bước máy xong, Kiểm tra xong, Duyệt & đăng đang chờ chủ kênh", () => {
    const progress = progressOf({ agent: { state: "done", log: [] }, images: { state: "done", log: [] }, tts: { state: "done", log: [] }, video: { state: "done", log: [] } });
    expect(stepStrip(progress, "awaiting_approval").map((step) => step.state)).toEqual(["done", "done", "done", "done", "done", "run"]);
  });

  it("đã đăng mà progress rỗng: cả 6 bước xong", () => {
    expect(stepStrip(progressOf({}), "published").map((step) => step.state)).toEqual(["done", "done", "done", "done", "done", "done"]);
  });

  it("bước ghép xong mà còn đang dựng: Kiểm tra là bước chạy", () => {
    const progress = progressOf({ agent: { state: "done", log: [] }, images: { state: "done", log: [] }, tts: { state: "done", log: [] }, video: { state: "done", log: [] } });
    expect(stepStrip(progress, "rendering").map((step) => step.state)).toEqual(["done", "done", "done", "done", "run", "wait"]);
  });

  it("bước lỗi hiện error, các bước sau chờ", () => {
    const progress = progressOf({ agent: { state: "done", log: [] }, images: { state: "error", error: "hết quota", log: [] } });
    expect(stepStrip(progress, "failed").map((step) => step.state)).toEqual(["done", "error", "wait", "wait", "wait", "wait"]);
  });
});

describe("runningLine", () => {
  it("đọc giọng đoạn 168/272", () => {
    expect(runningLine(ttsRunning())).toBe("Đọc giọng: đoạn 168/272");
  });

  it("đo được tốc độ từ log thì thêm còn ~N phút", () => {
    const progress = progressOf({
      tts: { state: "run", startedAt: "2026-12-20T10:00:00Z", tickAt: "2026-12-20T11:00:00Z", long: { done: 100, total: 200 }, log: [] },
    });
    expect(runningLine(progress)).toBe("Đọc giọng: đoạn 100/200 · còn ~60 phút");
  });

  it("không bước nào chạy thì null", () => {
    expect(runningLine(progressOf({ tts: { state: "done", log: [] } }))).toBeNull();
  });

  it("phần trăm của bước đang chạy là done/total", () => {
    expect(runningFraction(ttsRunning())).toBeCloseTo(168 / 272);
    expect(runningFraction(progressOf({}))).toBeNull();
  });
});

describe("buildTimelineModel", () => {
  it("chỉ mục khớp bản dựng: ô đã xong có khung hình, có địa chỉ ảnh lưới", () => {
    const model = buildTimelineModel({ videoId: 10100, index: indexOf({}), longAssetId: LONG_ASSET_ID, progress: progressOf({}) });
    expect(model.cells.map((cell) => cell.state)).toEqual([SegmentState.Done, SegmentState.Done, SegmentState.Done]);
    expect(model.sprite?.url).toBe(`/api/videos/10100/storyboard.jpg?v=${SPRITE_ASSET_ID}`);
  });

  it("chỉ mục lệch assetId: không có ảnh lưới, dùng đoạn đọc giọng làm ô ước lượng", () => {
    const model = buildTimelineModel({ videoId: 10100, index: indexOf({ sourceAssetId: 999 }), longAssetId: LONG_ASSET_ID, progress: ttsRunning() });
    expect(model.sprite).toBeNull();
    expect(model.cells).toHaveLength(272);
    expect(model.cells[167].state).toBe(SegmentState.Done);
    expect(model.cells[168].state).toBe(SegmentState.Run);
    expect(model.cells[0].state).toBe(SegmentState.Done);
    expect(model.cells[271].state).toBe(SegmentState.Wait);
  });

  it("video không radio chưa có chỉ mục: lấy đoạn từ progress.scenes.long", () => {
    const progress: VideoProgress = { steps: {}, scenes: { long: [{ i: 0, start: 0, end: 12, text: "Cảnh một", prompt: "", action: false }], short: [] } };
    const model = buildTimelineModel({ videoId: 7, index: null, longAssetId: null, progress });
    expect(model.cells.map((cell) => cell.text)).toEqual(["Cảnh một"]);
  });
});

describe("pipelineRefreshMs (RV-AC-1 poll)", () => {
  const NOW_MS = Date.parse("2026-12-20T12:00:00Z");
  const minutesAgo = (minutes: number) => new Date(NOW_MS - minutes * 60_000).toISOString();
  const runningTts = (logMinutesAgo: number) => progressOf({ tts: { state: "run", log: [{ at: minutesAgo(logMinutesAgo), text: "x" }], long: { done: 1, total: 9 } } });

  it("bước đang chạy, log cuối cũ 15 phút: vẫn poll nhanh 5 giây", () => {
    expect(pipelineRefreshMs({ progress: runningTts(15), status: "rendering", updatedAt: minutesAgo(1), nowMs: NOW_MS })).toBe(LIVE_REFRESH_MS);
  });

  it("bước đang chạy dù log cũ cả giờ (ghép video không ghi tiến độ): vẫn poll nhanh", () => {
    expect(pipelineRefreshMs({ progress: runningTts(90), status: "rendering", updatedAt: minutesAgo(1), nowMs: NOW_MS })).toBe(LIVE_REFRESH_MS);
  });

  it("queued chưa bước nào chạy, updatedAt 2 phút trước: poll chậm 60 giây", () => {
    expect(pipelineRefreshMs({ progress: progressOf({}), status: "queued", updatedAt: minutesAgo(2), nowMs: NOW_MS })).toBe(LIVE_SLOW_REFRESH_MS);
    expect(LIVE_SLOW_REFRESH_MS).toBe(60_000);
  });

  it("rendering không bước chạy, updatedAt 40 phút trước (kẹt): dừng poll", () => {
    expect(pipelineRefreshMs({ progress: progressOf({}), status: "rendering", updatedAt: minutesAgo(40), nowMs: NOW_MS })).toBeNull();
  });

  it("không còn rendering/queued dù còn dấu vết chạy: không poll", () => {
    expect(pipelineRefreshMs({ progress: runningTts(1), status: "awaiting_approval", updatedAt: minutesAgo(1), nowMs: NOW_MS })).toBeNull();
  });
});

describe("buildTimelineModel — video đã dựng nhưng thiếu storyboard (AC-2)", () => {
  it("đọc giọng đã xong, chưa có chỉ mục: mọi ô sọc (wait), không ô xanh trơn", () => {
    const progress = progressOf({ tts: { state: "done", long: { done: 5, total: 5 }, log: [] } });
    const model = buildTimelineModel({ videoId: 10100, index: null, longAssetId: LONG_ASSET_ID, progress });
    expect(model.cells).toHaveLength(5);
    expect(model.cells.every((cell) => cell.state === SegmentState.Wait)).toBe(true);
    expect(model.sprite).toBeNull();
    expect(model.isFramesMissing).toBe(true);
  });

  it("HTML: nhãn và chú thích ghi Chưa có khung hình, không ghi Chưa tới", () => {
    const progress = progressOf({ tts: { state: "done", long: { done: 5, total: 5 }, log: [] } });
    const model = buildTimelineModel({ videoId: 10100, index: null, longAssetId: LONG_ASSET_ID, progress });
    const html = htmlOf({ model });
    expect(html).toContain("Chưa có khung hình");
    expect(html).not.toContain("Chưa tới");
  });

  it("video đang dựng (chưa có long.mp4): ô sọc vẫn là Chưa tới", () => {
    const model = buildTimelineModel({ videoId: 10100, index: null, longAssetId: null, progress: ttsRunning() });
    expect(model.isFramesMissing).toBe(false);
    expect(htmlOf({ model })).toContain("Chưa tới");
  });
});

describe("collectSegmentNotes", () => {
  it("gom ghi chú theo thứ tự đoạn, mốc giờ của đoạn, bỏ ghi chú trắng", () => {
    const model = buildTimelineModel({ videoId: 10100, index: indexOf({}), longAssetId: LONG_ASSET_ID, progress: progressOf({}) });
    const notes = collectSegmentNotes(model.cells, { 2: " ảnh sai ", 1: "   ", 0: "câu đọc lỗi" });
    expect(notes).toEqual([{ at: 0, until: 20, note: "câu đọc lỗi" }, { at: 41, until: 70, note: "ảnh sai" }]);
  });
});

describe("TimelineView", () => {
  it("chỉ mục khớp: đúng một địa chỉ ảnh lưới storyboard.jpg trong HTML", () => {
    const html = htmlOf({});
    expect(html.match(/storyboard\.jpg/g)).toHaveLength(1);
    expect(html).toContain(`v=${SPRITE_ASSET_ID}`);
    expect(html).toContain("Bà Lài ngồi lặng sau vách tôn.");
  });

  it("chỉ mục lệch assetId: không có địa chỉ ảnh lưới, ô sọc", () => {
    const model = buildTimelineModel({ videoId: 10100, index: indexOf({ sourceAssetId: 999 }), longAssetId: LONG_ASSET_ID, progress: ttsRunning() });
    const html = htmlOf({ model });
    expect(html).not.toContain("storyboard.jpg");
    expect(html).toContain('data-state="wait"');
    expect(html).toContain('data-state="run"');
  });

  it("không có bước nào và không có đoạn: câu Chưa có đoạn nào", () => {
    const model = buildTimelineModel({ videoId: 10100, index: null, longAssetId: null, progress: progressOf({}) });
    expect(htmlOf({ model, player: null })).toContain("Chưa có đoạn nào");
  });

  it("có nút Phát đoạn này, ô ghi chú theo đoạn và trình phát", () => {
    const html = htmlOf({});
    expect(html).toContain("Phát đoạn này");
    expect(html).toContain("data-qc-player");
    expect(html).toContain("Ghi chú cho đoạn này");
  });

  it("dòng tiến độ hiện khi có bước chạy", () => {
    expect(htmlOf({ runningLine: "Đọc giọng: đoạn 168/272", runningFraction: 0.6, refreshMs: LIVE_REFRESH_MS })).toContain("Đọc giọng: đoạn 168/272");
  });
});

describe("playFromSegmentStart", () => {
  it("đặt currentTime đúng mốc bắt đầu đoạn rồi phát", () => {
    const play = vi.fn().mockResolvedValue(undefined);
    const player = { currentTime: 0, play } as unknown as HTMLVideoElement;
    playFromSegmentStart(player, 2470);
    expect(player.currentTime).toBe(2470);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("không có trình phát thì không ném lỗi", () => {
    expect(() => playFromSegmentStart(null, 10)).not.toThrow();
  });
});

describe("startLiveRefresh", () => {
  it("không có bước chạy thì không đặt interval", () => {
    const timers = { start: vi.fn(), stop: vi.fn() };
    const stop = startLiveRefresh({ isLive: false, refresh: vi.fn(), timers });
    stop();
    expect(timers.start).not.toHaveBeenCalled();
    expect(timers.stop).not.toHaveBeenCalled();
  });

  it("poll chậm: dùng đúng chu kỳ truyền vào", () => {
    const timers = { start: vi.fn().mockReturnValue(1), stop: vi.fn() };
    startLiveRefresh({ isLive: true, refresh: vi.fn(), timers, intervalMs: LIVE_SLOW_REFRESH_MS });
    expect(timers.start).toHaveBeenCalledWith(expect.any(Function), 60_000);
  });

  it("có bước chạy: làm mới mỗi 5 giây và dừng khi dọn", () => {
    const refresh = vi.fn();
    const timers = { start: vi.fn().mockReturnValue(42), stop: vi.fn() };
    const stop = startLiveRefresh({ isLive: true, refresh, timers });
    expect(timers.start).toHaveBeenCalledWith(expect.any(Function), LIVE_REFRESH_MS);
    expect(LIVE_REFRESH_MS).toBe(5000);
    timers.start.mock.calls[0][0]();
    expect(refresh).toHaveBeenCalledTimes(1);
    stop();
    expect(timers.stop).toHaveBeenCalledWith(42);
  });
});

describe("trang chính video", () => {
  it("không còn render sơ đồ FlowStudio ở tab Tổng quan, vẫn còn ở tab Nâng cao", () => {
    const overview = readFileSync(new URL("../video-overview.tsx", import.meta.url), "utf8");
    const advanced = readFileSync(new URL("../video-advanced.tsx", import.meta.url), "utf8");
    expect(overview).not.toContain("FlowStudio");
    expect(overview).toContain("TimelineView");
    expect(advanced).toContain("FlowStudio");
  });
});

describe("ghi chú đoạn chỉ hiện khi Trả về dùng được", () => {
  it("canReturn false: ẩn ô ghi chú, có một dòng giải thích", () => {
    const html = htmlOf({ box: { ...OWNER_BOX, canReturn: false } });
    expect(html).not.toContain("Ghi chú cho đoạn này");
    expect(html).toContain("Ghi chú đoạn dùng được khi video chờ bạn duyệt.");
  });

  it("canReturn true: có ô ghi chú, không có dòng giải thích", () => {
    const html = htmlOf({});
    expect(html).toContain("Ghi chú cho đoạn này");
    expect(html).not.toContain("Ghi chú đoạn dùng được khi");
  });
});

describe("OwnerBoxView với ghi chú theo đoạn", () => {
  const notes = [{ at: 0, until: 20, note: "ảnh lệch" }, { at: 41, until: 70, note: "câu đọc sai" }];

  it("có ghi chú: tự mở form, nhãn nút nêu số ghi chú, có bản xem trước và bộ đếm", () => {
    const html = renderToStaticMarkup(createElement(OwnerBoxView, { box: OWNER_BOX, videoId: 1, assetId: 5, notes }));
    expect(html).toContain("Trả về kèm 2 ghi chú");
    expect(html).toContain("[00:00–00:20] ảnh lệch");
    expect(html).toContain("ký tự");
  });

  it("không có ghi chú: form chưa mở, chỉ có liên kết nhỏ", () => {
    const html = renderToStaticMarkup(createElement(OwnerBoxView, { box: OWNER_BOX, videoId: 1, assetId: 5, notes: [] }));
    expect(html).toContain("Trả về kèm ghi chú");
    expect(html).not.toContain("ký tự");
  });
});

describe("qcEmptyText", () => {
  it("chỉ nói chưa dựng xong khi thật sự chưa có bản dựng", async () => {
    const { qcEmptyText } = await import("../video-overview");
    expect(qcEmptyText(false)).toBe("Chưa kiểm tra vì video chưa dựng xong.");
    expect(qcEmptyText(true)).toBe("Chưa có nhận xét QC cho bản này.");
  });
});
