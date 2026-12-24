import { describe, expect, it } from "vitest";
import { WebWriteEventKind } from "@/lib/story/enums/WebWriteEventKind.enum";
import { buildMonitorBoard } from "./build-monitor-board";
import { FaultFix } from "./enums/FaultFix.enum";
import { VerdictTone } from "./enums/VerdictTone.enum";
import { minutesAgo, monitorFacts, monitorVideo, NOW } from "./__tests__/monitor-fixtures";
import type { MonitorFacts, WebArtFacts } from "./monitor.types";

function board(patch: Partial<MonitorFacts> = {}) {
  const facts = monitorFacts(patch);

  return buildMonitorBoard({ facts, now: NOW });
}

function artWait(seenMinutes: number) {
  const seen = minutesAgo(seenMinutes);
  const webArt: WebArtFacts = { done: 1, total: 4, attempts: 0, lastError: "", doneAt: [seen], pendingSince: minutesAgo(60), activityAt: seen };

  return monitorVideo({ id: 2, status: "queued", error: "Chờ vẽ ảnh trên trình duyệt: 3 ảnh", webArt });
}

describe("bảng trang Tình trạng", () => {
  it("AC-1 không có gì hỏng hay cần bạn thì nói máy chạy ổn", () => {
    const { verdict } = board({ videos: [monitorVideo()] });

    expect(verdict).toMatchObject({ tone: VerdictTone.Ok, headline: "Máy đang chạy ổn. Bạn không cần làm gì." });
  });

  it("AC-1 không có video nào thì nói máy đang rảnh", () => {
    expect(board().verdict.headline).toBe("Máy đang rảnh. Bạn không cần làm gì.");
  });

  it("AC-2 video chờ vẽ ảnh đếm một lần ở Đang làm, không vào Hỏng thật", () => {
    const result = board({ videos: [artWait(2)] });
    const ids = result.jobs.map((job) => job.id);

    expect(ids).toEqual([2]);
    expect(result.faults).toEqual([]);
  });

  it("AC-3 Chrome vắng thì câu đầu bảo mở Chrome, nêu số ảnh và chương", () => {
    const { verdict } = board({ videos: [artWait(47)], browserSeenAt: minutesAgo(47) });

    expect(verdict).toMatchObject({ tone: VerdictTone.You, headline: "Cần bạn mở Chrome trên máy tính.", needsBrowser: true });
    expect(verdict.detail).toContain("3 ảnh của Ch.41");
  });

  it("còn chương chờ viết mà Chrome vắng thì cũng cần bạn mở Chrome", () => {
    const { verdict } = board({ writeQueue: 2, browserSeenAt: minutesAgo(30) });

    expect(verdict.detail).toContain("2 chương chờ viết");
  });

  it("AC-5 mất nhịp tim thì có mục hỏng với đúng một nút dựng lại", () => {
    const { faults, verdict } = board({ videos: [monitorVideo({ updatedAt: minutesAgo(32) })] });

    expect(faults).toHaveLength(1);
    expect(faults[0]).toMatchObject({ fix: FaultFix.Rerender, fixLabel: "Dựng lại video" });
    expect(faults[0].why).toContain("Máy dựng đã tắt giữa chừng");
    expect(verdict.tone).toBe(VerdictTone.Bad);
  });

  it.each([
    [{ error: "ffmpeg lỗi: Command failed" }, FaultFix.Rerender],
    [{ error: "codex (gói) đăng nhập hết hạn: x" }, FaultFix.SignInAi],
    [{ error: "ffmpeg lỗi: x", hasYoutube: true }, FaultFix.OpenVideo],
    [{ status: "ready" as const, uploadStatus: "failed" as const, uploadError: "Upload YouTube lỗi: token youtube đã hết hạn" }, FaultFix.ReconnectYoutube],
    [{ status: "ready" as const, uploadStatus: "failed" as const, uploadError: "Upload YouTube lỗi: 500 máy chủ" }, FaultFix.Republish],
  ])("AC-6 lỗi %j có đúng nút %s và giữ chi tiết gốc", (patch, fix) => {
    const video = monitorVideo({ status: "failed", ...patch });
    const [fault] = board({ videos: [video] }).faults;

    expect(fault.fix).toBe(fix);
    expect(fault.detail).toBe(video.error ?? video.uploadError);
  });

  it("AC-7 video cũ chỉ cộng vào dòng video cũ bị dừng", () => {
    const result = board({ videos: [monitorVideo({ status: "failed", channel: "main" })] });

    expect(result).toMatchObject({ oldCount: 1, faults: [], jobs: [] });
  });

  it("video dựng xong chờ duyệt và kịch bản bị giữ được đếm riêng", () => {
    const videos = [monitorVideo({ id: 1, status: "held", hasExport: true }), monitorVideo({ id: 2, status: "held" })];

    expect(board({ videos })).toMatchObject({ review: { count: 1, firstId: 1 }, held: { count: 1, firstId: 2 }, jobs: [] });
  });

  it("hơn 5 video đang làm thì hiện 5 và đếm đủ", () => {
    const videos = [1, 2, 3, 4, 5, 6, 7].map((id) => monitorVideo({ id }));
    const result = board({ videos });

    expect(result.jobs).toHaveLength(5);
    expect(result.jobTotal).toBe(7);
  });

  it("AC-13 đã tạm dừng AI thì câu đầu nói đang tạm dừng", () => {
    expect(board({ isPaused: true }).verdict).toMatchObject({ headline: "AI đang tạm dừng.", isPaused: true });
  });

  it("vừa xong gộp nhật ký bước dựng và bài viết, mới nhất trước", () => {
    const tts = { state: "done", finishedAt: minutesAgo(10).toISOString(), log: [] };
    const writeLog = [{ at: minutesAgo(5).toISOString(), chapterId: 9, kind: WebWriteEventKind.Finished }];
    const { feed } = board({ videos: [monitorVideo({ progress: { steps: { tts } } })], writeLog });
    const texts = feed.map((entry) => entry.text);

    expect(texts).toEqual(["Chrome viết xong một chương truyện", "Ch.41 đọc xong giọng"]);
  });

  it("AC-6 lỗi ghép phim gọi đúng tên dù tiến độ không ghi bước hỏng", () => {
    const [fault] = board({ videos: [monitorVideo({ status: "failed", error: "ffmpeg lỗi: x" })] }).faults;

    expect(fault.title).toBe("Ch.41 không dựng được video");
  });

  it("video chờ duyệt của kênh còn chạy vẫn đếm là chờ duyệt dù truyện tạm ngưng tự viết, như trang Video", () => {
    const videos = [monitorVideo({ id: 1, status: "held", hasExport: true, channel: "lich-su", isSeriesRunning: false })];

    expect(board({ videos })).toMatchObject({ review: { count: 1 }, oldCount: 0 });
  });

  it("AC-1 video đang dựng luôn nằm ở Đang làm, kể cả khi truyện đã tắt tự viết hoặc kênh đã ngưng", () => {
    const videos = [monitorVideo({ id: 1, isSeriesRunning: false }), monitorVideo({ id: 2, channel: "main" })];

    expect(board({ videos })).toMatchObject({ jobTotal: 2, oldCount: 0 });
  });

  it("AC-6 đăng lỗi rồi xếp dựng lại thì là đang chờ dựng, không mời Đăng lại mà server từ chối", () => {
    const requeued = monitorVideo({ status: "queued", uploadStatus: "failed", uploadError: "500" });
    const broken = monitorVideo({ status: "failed", uploadStatus: "failed", uploadError: "500" });

    expect(board({ videos: [requeued] }).faults).toEqual([]);
    expect(board({ videos: [broken] }).faults[0].fix).toBe(FaultFix.Rerender);
  });

  it("lượt QC giữ lại nằm ở phần chờ chủ kênh, không ghi là đang đăng", () => {
    const videos = [monitorVideo({ status: "failed", error: "QC: held — điểm thấp" })];
    const { jobs, faults, held, review } = board({ videos });

    expect([jobs, faults]).toEqual([[], []]);
    expect(held.count + review.count).toBe(1);
  });

  it("AC-6 đăng lỗi rồi chủ kênh tự đăng tay thì không còn báo hỏng", () => {
    const videos = [monitorVideo({ status: "published", uploadStatus: "failed", uploadError: "500" })];

    expect(board({ videos })).toMatchObject({ faults: [], jobTotal: 0, oldCount: 0 });
  });

  it("video còn chờ Chrome vẽ của truyện tạm ngưng tự viết vẫn hiện ở Đang làm", () => {
    expect(board({ videos: [{ ...artWait(1), isSeriesRunning: false }] })).toMatchObject({ jobTotal: 1, oldCount: 0 });
  });
});
