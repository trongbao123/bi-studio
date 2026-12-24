import { describe, expect, it } from "vitest";
import { minutesAgo, monitorFacts, monitorVideo, NOW } from "./__tests__/monitor-fixtures";
import { buildMonitorBoard } from "./build-monitor-board";
import { describeJob } from "./describe-job";
import type { MonitorVideo } from "./monitor.types";

const HOUR_MS = 3_600_000;

const textOf = ({ browserMinutes = 1, ...patch }: Partial<MonitorVideo> & { browserMinutes?: number }) => {
  const facts = monitorFacts({ videos: [monitorVideo(patch)], browserSeenAt: minutesAgo(browserMinutes) });
  const [job] = buildMonitorBoard({ facts, now: NOW }).jobs;

  return describeJob({ job, now: NOW });
};

const step = (patch: object) => ({ state: "run", log: [{ at: minutesAgo(1).toISOString(), text: "x" }], ...patch });

describe("chữ của một video đang làm", () => {
  it("AC-9 đếm được thì ghi đã xong bao nhiêu và còn khoảng bao lâu", () => {
    const tts = step({ startedAt: minutesAgo(20).toISOString(), long: { done: 88, total: 142 } });
    const text = textOf({ progress: { steps: { tts } } });

    expect(text.note).toBe("Đọc xong 88 trên 142 đoạn.");
    expect(text.left.main).toMatch(/^Khoảng \d+ phút$/);
    expect(text.percent).toBe(62);
  });

  it("AC-4 đang ghép bản cuối không nói kẹt hay hỏng", () => {
    const video = step({ log: [{ at: minutesAgo(35).toISOString(), text: "x" }], long: { done: 9, total: 9 } });
    const text = textOf({ progress: { steps: { video } } });

    expect(text.note).toContain("Đang ghép bản cuối");
    expect(text.left).toEqual({ main: "Chưa đoán được", sub: "35 phút ở đoạn ghép" });
  });

  it("AC-3 Chrome vắng thì nói đang đứng chờ Chrome", () => {
    const webArt = { done: 3, total: 4, attempts: 0, lastError: "", doneAt: [], pendingSince: minutesAgo(90), activityAt: minutesAgo(90) };
    const text = textOf({ status: "queued", error: "Chờ vẽ ảnh trên trình duyệt: 1 ảnh", webArt, browserMinutes: 47 });

    expect(text.note).toBe("Chờ Chrome làm tiếp: 3 trên 4 ảnh.");
    expect(text.left).toEqual({ main: "Đang đứng", sub: "đã 47 phút" });
  });

  it("AC-10 sát giờ, trễ và chưa xếp giờ", () => {
    expect(textOf({ publishAt: new Date(NOW.getTime() + 5 * HOUR_MS) }).when.sub).toBe("Còn 5 giờ, sát giờ");
    expect(textOf({ publishAt: new Date(NOW.getTime() - 2 * HOUR_MS) }).when.sub).toBe("Đã trễ 2 giờ");
    expect(textOf({}).when.main).toBe("Chưa xếp giờ");
  });
});
