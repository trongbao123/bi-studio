import { describe, expect, it } from "vitest";
import { canOwnerApprove, describeQcHold, longAssetIdOf, formatQcTime, splitTodoVideos, videoHubHref, type ReviewCandidate } from "./video-review";

const video = (patch: Partial<ReviewCandidate> = {}): ReviewCandidate => ({ status: "awaiting_approval", uploadStatus: "none", error: null, youtubeVideoId: null, ...patch });

describe("canOwnerApprove (khớp reviewableVideo ở studio/actions.ts)", () => {
  it("chờ duyệt và đang giữ lại đều duyệt được", () => {
    expect(canOwnerApprove(video())).toBe(true);
    expect(canOwnerApprove(video({ status: "held" }))).toBe(true);
  });

  it("failed mang lỗi 'QC: approval…' duyệt được; failed lỗi khác thì không", () => {
    expect(canOwnerApprove(video({ status: "failed", error: "QC: approval — AI chưa chấm đủ" }))).toBe(true);
    expect(canOwnerApprove(video({ status: "failed", error: "QC: held — điểm thấp" }))).toBe(false);
    expect(canOwnerApprove(video({ status: "failed", error: "ffmpeg lỗi: x" }))).toBe(false);
    expect(canOwnerApprove(video({ status: "failed", error: null }))).toBe(false);
  });

  it("đã có trên YouTube hoặc đang upload thì không duyệt", () => {
    expect(canOwnerApprove(video({ youtubeVideoId: "abc" }))).toBe(false);
    expect(canOwnerApprove(video({ uploadStatus: "uploading" }))).toBe(false);
    expect(canOwnerApprove(video({ uploadStatus: "failed" }))).toBe(true);
  });

  it("trạng thái khác không duyệt", () => {
    expect(canOwnerApprove(video({ status: "ready" }))).toBe(false);
    expect(canOwnerApprove(video({ status: "rendering" }))).toBe(false);
  });
});

describe("splitTodoVideos", () => {
  it("video chờ duyệt/giữ lại và failed 'QC: approval' vào nhóm review, lỗi thật vào broken", () => {
    const rows = [
      { id: 1, ...video() },
      { id: 2, ...video({ status: "held" }) },
      { id: 3, ...video({ status: "failed", error: "QC: approval — thiếu AI" }) },
      { id: 4, ...video({ status: "failed", error: "ffmpeg lỗi" }) },
      { id: 5, ...video({ status: "ready", uploadStatus: "failed" }) },
    ];
    const { review, broken } = splitTodoVideos(rows, 8);
    expect(review.map((r) => r.id)).toEqual([1, 2, 3]);
    expect(broken.map((r) => r.id)).toEqual([4, 5]);
  });

  it("mỗi nhóm bị chặn trần riêng — hàng chờ duyệt không nuốt chỗ của video lỗi", () => {
    const rows = [...Array.from({ length: 5 }, (_, i) => ({ id: i, ...video() })), { id: 99, ...video({ status: "failed", error: "x" }) }];
    const { review, broken } = splitTodoVideos(rows, 2);
    expect(review).toHaveLength(2);
    expect(broken.map((r) => r.id)).toEqual([99]);
  });
});

describe("videoHubHref", () => {
  it("trỏ đúng tab chứa video để panel mở được", () => {
    expect(videoHubHref("failed", 7)).toBe("/videos?loc=failed&v=7");
    expect(videoHubHref("awaiting_approval", 7)).toBe("/videos?loc=review&v=7");
    expect(videoHubHref("held", 7)).toBe("/videos?loc=review&v=7");
    expect(videoHubHref("ready", 7)).toBe("/videos?loc=ready&v=7");
  });
});

describe("formatQcTime", () => {
  it("mm:ss và h:mm:ss", () => {
    expect(formatQcTime(65.4)).toBe("1:05");
    expect(formatQcTime(3725)).toBe("1:02:05");
    expect(formatQcTime(-3)).toBe("0:00");
  });
});

const issue = (at: number, severity: "major" | "minor", note = `lỗi ${at}`) => ({ at, until: at + 5, criterion: "pacing" as const, severity, note, suggestion: "sửa" });

describe("describeQcHold", () => {
  it("so điểm với ngưỡng và báo thấp hơn ngưỡng", () => {
    const hold = describeQcHold({ score: 84.26, passScore: 90, aiUnavailable: null, cpuBudgetExhausted: false, issues: [] });
    expect(hold.scoreLine).toBe("Điểm QC 84.3 · ngưỡng đạt 90");
    expect(hold.belowThreshold).toBe(true);
  });

  it("chưa có điểm thì nói rõ AI chưa chấm", () => {
    const hold = describeQcHold({ score: null, passScore: 90, aiUnavailable: "quota", cpuBudgetExhausted: false, issues: [] });
    expect(hold.scoreLine).toBe("Chưa có điểm QC · ngưỡng đạt 90");
    expect(hold.belowThreshold).toBe(false);
  });

  it("nguyên nhân AI chưa chấm bằng tiếng Việt", () => {
    const note = (aiUnavailable: Parameters<typeof describeQcHold>[0]["aiUnavailable"], cpuBudgetExhausted = false) =>
      describeQcHold({ score: 95, passScore: 90, aiUnavailable, cpuBudgetExhausted, issues: [] }).aiNote;
    expect(note("quota")).toBe("AI chưa chấm được — hết hạn mức");
    expect(note("cpu")).toBe("QC CPU lỗi — AI chưa chấm đủ");
    expect(note("kaggle")).toBe("QC trên Kaggle lỗi — AI chưa chấm đủ");
    expect(note("disabled")).toBe("QC AI đang tắt — chưa có điểm AI");
    expect(note("infrastructure")).toBe("Hạ tầng QC lỗi — AI chưa chấm đủ");
    expect(note(null, true)).toBe("Hết ngân sách QC CPU — AI chưa chấm hết các đoạn mẫu");
    expect(note(null)).toBeNull();
  });

  it("lấy 3 lỗi đầu: nghiêm trọng trước, rồi theo thời gian, kèm mốc", () => {
    const hold = describeQcHold({ score: 80, passScore: 90, aiUnavailable: null, cpuBudgetExhausted: false, issues: [issue(300, "minor"), issue(10, "minor"), issue(125, "major"), issue(40, "major"), issue(5, "minor")] });
    expect(hold.issues.map((i) => [i.at, i.time, i.major])).toEqual([[40, "0:40", true], [125, "2:05", true], [5, "0:05", false]]);
    expect(hold.totalIssues).toBe(5);
  });
});

describe("longAssetIdOf (bản xuất chủ kênh duyệt ở trang chi tiết)", () => {
  it("lấy id asset long.mp4, thiếu thì null", () => {
    expect(longAssetIdOf({ "long.mp4": 42, "thumb.jpg": 7 })).toBe(42);
    expect(longAssetIdOf({ "thumb.jpg": 7 })).toBeNull();
    expect(longAssetIdOf(null)).toBeNull();
  });
});
