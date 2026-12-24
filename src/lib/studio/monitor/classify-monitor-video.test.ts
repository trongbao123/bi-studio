import { describe, expect, it } from "vitest";
import { classifyMonitorVideo } from "./classify-monitor-video";
import { describeSchedule } from "./describe-schedule";
import { MonitorStage } from "./enums/MonitorStage.enum";
import { MonitorState } from "./enums/MonitorState.enum";
import { NeedKind } from "./enums/NeedKind.enum";
import { ScheduleState } from "./enums/ScheduleState.enum";
import { minutesAgo, monitorVideo, NOW } from "./__tests__/monitor-fixtures";
import type { MonitorVideo, WebArtFacts } from "./monitor.types";

function classify({ browserSeenAt = minutesAgo(1), ...patch }: Partial<MonitorVideo> & { browserSeenAt?: Date | null }) {
  const video = monitorVideo(patch);

  return classifyMonitorVideo({ video, browserSeenAt, now: NOW });
}

function runningStep({ step, idle, done, total, startedAt = 60 }: { step: string; idle: number; done?: number; total?: number; startedAt?: number }) {
  const long = total === undefined ? undefined : { done, total };
  const progress = { state: "run", startedAt: minutesAgo(startedAt).toISOString(), tickAt: minutesAgo(idle).toISOString(), long, log: [] };

  return { steps: { [step]: progress } };
}

function webArt(patch: Partial<WebArtFacts> = {}): WebArtFacts {
  return { done: 1, total: 4, attempts: 0, lastError: "", doneAt: [minutesAgo(5)], pendingSince: minutesAgo(30), activityAt: minutesAgo(5), ...patch };
}

const WAIT_ART: Partial<MonitorVideo> = { status: "queued", error: "Chờ vẽ ảnh trên trình duyệt: 3 ảnh", webArt: webArt() };

describe("phân loại video của trang Tình trạng", () => {
  it("AC-2 video chờ vẽ ảnh với Chrome còn sống là đang chờ ở chặng Vẽ ảnh", () => {
    expect(classify(WAIT_ART)).toMatchObject({ state: MonitorState.Waiting, stage: MonitorStage.Art, done: 1, total: 4 });
  });

  it("AC-3 còn ảnh chờ và Chrome vắng quá 10 phút là cần bạn", () => {
    const art = webArt({ activityAt: minutesAgo(47), doneAt: [minutesAgo(47)] });
    const result = classify({ ...WAIT_ART, webArt: art, browserSeenAt: minutesAgo(47) });

    expect(result).toMatchObject({ state: MonitorState.NeedsOwner, need: NeedKind.Chrome, idleMinutes: 47 });
  });

  it("Chrome sống nhưng không xong ảnh nào quá 20 phút là chậm", () => {
    const art = webArt({ activityAt: minutesAgo(25), doneAt: [minutesAgo(25)] });

    expect(classify({ ...WAIT_ART, webArt: art }).state).toBe(MonitorState.Slow);
  });

  it.each([
    ["ảnh lỗi từ 3 lần", { attempts: 3, lastError: "không tải được" }, NeedKind.ImageFailing],
    ["ChatGPT báo hết lượt", { attempts: 1, lastError: "You've hit the image limit" }, NeedKind.ChatLimit],
  ])("%s là cần bạn", (_name, patch, need) => {
    expect(classify({ ...WAIT_ART, webArt: webArt(patch) })).toMatchObject({ state: MonitorState.NeedsOwner, need });
  });

  it("AC-4 đang ghép 35 phút không dòng mới, nhịp tim mới, vẫn là đang chạy và không đoán giờ", () => {
    const result = classify({ progress: runningStep({ step: "video", idle: 35, startedAt: 35 }) });

    expect(result).toMatchObject({ state: MonitorState.Running, stage: MonitorStage.Video, isJoining: true, etaMinutes: null });
  });

  it.each([
    ["video", 91, {}, MonitorState.Slow],
    ["video", 21, { done: 10, total: 80 }, MonitorState.Slow],
    ["video", 21, { done: 80, total: 80 }, MonitorState.Running],
    ["tts", 16, { done: 10, total: 80 }, MonitorState.Slow],
    ["tts", 14, { done: 10, total: 80 }, MonitorState.Running],
    ["images", 21, { done: 1, total: 4 }, MonitorState.Slow],
    ["agent", 21, {}, MonitorState.Slow],
  ])("bước %s đứng %i phút thành %s", (step, idle, part, state) => {
    expect(classify({ progress: runningStep({ step, idle, ...part }) }).state).toBe(state);
  });

  it("chọn bước còn việc khi nhiều bước cùng chạy", () => {
    const images = { state: "run", long: { done: 1, total: 1 }, log: [] };
    const progress = { steps: { images, video: { state: "run", log: [] } } };

    expect(classify({ progress }).stage).toBe(MonitorStage.Video);
  });

  it("AC-5 mất nhịp tim quá 10 phút là hỏng, máy đã tắt", () => {
    const result = classify({ updatedAt: minutesAgo(31), progress: runningStep({ step: "video", idle: 31 }) });

    expect(result).toMatchObject({ state: MonitorState.Broken, isMachineDead: true });
  });

  it("video hoàn tất metadata lịch sử không có nhịp tim nên không bị coi là máy tắt", () => {
    expect(classify({ updatedAt: minutesAgo(50), isHeartbeatFree: true }).state).not.toBe(MonitorState.Broken);
  });

  it("bước báo lỗi khi đang dựng là hỏng", () => {
    const progress = { steps: { tts: { state: "error", error: "tts lỗi", log: [] } } };

    expect(classify({ progress })).toMatchObject({ state: MonitorState.Broken, stage: MonitorStage.Voice });
  });

  it("AC-6 video failed của kênh đang chạy là hỏng", () => {
    expect(classify({ status: "failed", error: "ffmpeg lỗi: x" }).state).toBe(MonitorState.Broken);
  });

  it.each([
    ["kênh đã ngưng", { channel: "main" }],
    ["truyện đã ngưng", { isSeriesRunning: false }],
    ["đã có bản mới", { isLatest: false }],
  ])("AC-7 video failed thuộc %s là video cũ", (_name, patch) => {
    expect(classify({ status: "failed", error: "ffmpeg lỗi: x", ...patch }).state).toBe(MonitorState.Old);
  });

  it("video QC chờ chủ kênh xem không phải hỏng", () => {
    expect(classify({ status: "failed", error: "QC: approval — xem lại" }).state).toBe(MonitorState.Waiting);
  });

  it("đăng lỗi là hỏng ở chặng Đăng", () => {
    const result = classify({ status: "ready", uploadStatus: "failed", uploadError: "Upload YouTube lỗi: 500" });

    expect(result).toMatchObject({ state: MonitorState.Broken, stage: MonitorStage.Publish });
  });

  it.each([[59, MonitorState.Running], [61, MonitorState.Broken]])("đang đăng %i phút là %s", (minutes, state) => {
    expect(classify({ status: "ready", uploadStatus: "uploading", updatedAt: minutesAgo(minutes) }).state).toBe(state);
  });

  it.each([[359, MonitorState.Waiting], [361, MonitorState.Slow]])("xếp hàng %i phút là %s", (minutes, state) => {
    expect(classify({ status: "queued", updatedAt: minutesAgo(minutes) }).state).toBe(state);
  });

  it("hết hạn mức AI lúc xếp hàng là chờ, không tính chậm", () => {
    const result = classify({ status: "queued", updatedAt: minutesAgo(600), error: "codex (gói) hết lượt: x" });

    expect(result).toMatchObject({ state: MonitorState.Waiting, isWaitingQuota: true });
  });

  it.each([
    [1, 5, MonitorState.Waiting],
    [1, 25, MonitorState.Slow],
    [30, 25, MonitorState.NeedsOwner],
  ])("chờ tiêu đề với Chrome thấy cách %i phút và đứng %i phút là %s", (seen, idle, state) => {
    const webText = { lastError: "", activityAt: minutesAgo(idle), pendingSince: minutesAgo(idle) };
    const result = classify({ status: "queued", webText, browserSeenAt: minutesAgo(seen) });

    expect(result).toMatchObject({ state, stage: MonitorStage.Title });
  });

  it("AC-9 đếm được thì ước lượng thời gian còn lại của riêng bước", () => {
    const result = classify({ progress: runningStep({ step: "tts", idle: 0, done: 88, total: 142, startedAt: 20 }) });

    expect(result).toMatchObject({ done: 88, total: 142, etaMinutes: 12 });
  });

  it.each([
    ["dưới 10% tổng", { done: 14, total: 142 }],
    ["không có tổng", {}],
  ])("AC-9 %s thì không đoán", (_name, part) => {
    expect(classify({ progress: runningStep({ step: "tts", idle: 0, ...part }) }).etaMinutes).toBeNull();
  });

  it("vẽ web ước lượng theo nhịp các ảnh đã xong", () => {
    const art = webArt({ done: 2, doneAt: [minutesAgo(9), minutesAgo(5)] });

    expect(classify({ ...WAIT_ART, webArt: art }).etaMinutes).toBe(8);
  });
});

describe("kịp lịch đăng", () => {
  const hoursAhead = (hours: number) => minutesAgo(-hours * 60);

  it.each([
    [hoursAhead(13), ScheduleState.OnTime],
    [hoursAhead(8), ScheduleState.Watch],
    [hoursAhead(5), ScheduleState.Tight],
    [hoursAhead(-1), ScheduleState.Late],
    [null, ScheduleState.Unscheduled],
  ])("AC-10 hẹn %s là %s", (publishAt, state) => {
    expect(describeSchedule({ publishAt, now: NOW }).state).toBe(state);
  });
});
