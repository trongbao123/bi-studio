import { describe, expect, it } from "vitest";
import { actionsRunsUrl, availableVideoTools, canRewriteLifeStory, passVerdictView, pendingCleanupView, scoreVerdict, toolNeedsAi, videoToolCommand, type VideoToolInput } from "./video-tools";

const base: VideoToolInput = { status: "awaiting_approval", uploadStatus: "none", youtubeVideoId: null, slimRewriting: false, pendingAssetCleanup: false, rewriteProgress: null, life: true };

describe("availableVideoTools", () => {
  it("video chờ duyệt chuyện đời: đủ chấm QC lại, dựng lại, thumbnail, tiêu đề", () => {
    expect(availableVideoTools(base)).toEqual(["requc", "rerender", "lifethumbs", "retitle", "doctorscore"]);
  });

  it("video đang bị khoá hàng chỉ còn nút bỏ khoá", () => {
    expect(availableVideoTools({ ...base, slimRewriting: true, status: "queued" })).toEqual(["unlock"]);
  });

  it("còn cờ dọn ảnh cũ thì chỉ có nút Dọn ảnh cũ (không bỏ khoá, không dựng)", () => {
    const pending = { ...base, status: "queued", slimRewriting: true, pendingAssetCleanup: true } as const;
    expect(availableVideoTools({ ...pending, rewriteProgress: "finished" })).toEqual(["lifecleanup"]);
    expect(availableVideoTools({ ...pending, slimRewriting: false, rewriteProgress: "finished" })).toEqual(["lifecleanup"]);
  });

  it("còn cờ mà truyện đang viết → không có nút nào; viết bị gián đoạn → chỉ Viết lại truyện", () => {
    const pending = { ...base, status: "queued", slimRewriting: true, pendingAssetCleanup: true } as const;
    expect(availableVideoTools({ ...pending, rewriteProgress: "running" })).toEqual([]);
    expect(availableVideoTools({ ...pending, rewriteProgress: null })).toEqual([]);
    expect(availableVideoTools({ ...pending, rewriteProgress: "stalled" })).toEqual(["liferewrite"]);
  });

  it("còn cờ nhưng video không queued hoặc đã đăng → không có nút chết", () => {
    const pending = { ...base, slimRewriting: true, pendingAssetCleanup: true, rewriteProgress: "finished" } as const;
    expect(availableVideoTools({ ...pending, status: "ready" })).toEqual([]);
    expect(availableVideoTools({ ...pending, status: "queued", youtubeVideoId: "abc" })).toEqual([]);
  });

  it("kênh khác chuyện đời không có thumbnail/tiêu đề chuyện đời", () => {
    expect(availableVideoTools({ ...base, life: false })).toEqual(["requc", "rerender"]);
  });

  it("video đã đăng không chấm QC lại và không dựng lại, vẫn làm lại thumbnail/tiêu đề", () => {
    const published = { ...base, status: "published" as const, youtubeVideoId: "abc" };
    expect(availableVideoTools(published)).toEqual(["lifethumbs", "retitle", "doctorscore"]);
  });

  it("đang dựng thì không có công cụ nào", () => {
    expect(availableVideoTools({ ...base, status: "rendering" })).toEqual([]);
  });

  it("đang upload YouTube thì không dựng lại", () => {
    expect(availableVideoTools({ ...base, status: "ready", uploadStatus: "uploading" })).not.toContain("rerender");
  });

  it("video chờ render chỉ dựng lại + làm thumbnail/tiêu đề, không chấm QC", () => {
    expect(availableVideoTools({ ...base, status: "queued" })).toEqual(["rerender", "lifethumbs", "retitle", "doctorscore", "liferewrite"]);
  });
});

describe("canRewriteLifeStory — khớp đúng điều kiện pipeline/life-rewrite.ts", () => {
  const queued = { status: "queued", youtubeVideoId: null, slimRewriting: false, pendingAssetCleanup: false, rewriteProgress: null, life: true } as const;

  it("chuyện đời, video chờ dựng, chưa đăng, không bị khoá → được viết lại", () => {
    expect(canRewriteLifeStory(queued)).toBe(true);
  });

  it.each(["held", "awaiting_approval", "ready", "failed", "rendering", "published"] as const)("video %s → không viết lại (pipeline chỉ nhận queued)", (status) => {
    expect(canRewriteLifeStory({ ...queued, status })).toBe(false);
  });

  it("đã đăng YouTube, đang bị khoá viết lại, hoặc không phải chuyện đời → không viết lại", () => {
    expect(canRewriteLifeStory({ ...queued, youtubeVideoId: "abc" })).toBe(false);
    expect(canRewriteLifeStory({ ...queued, slimRewriting: true })).toBe(false);
    expect(canRewriteLifeStory({ ...queued, life: false })).toBe(false);
    expect(canRewriteLifeStory({ ...queued, slimRewriting: true, pendingAssetCleanup: true, rewriteProgress: "finished" })).toBe(false);
    expect(canRewriteLifeStory({ ...queued, slimRewriting: true, pendingAssetCleanup: true, rewriteProgress: "running" })).toBe(false);
  });

  it("còn cờ nhưng lượt viết đã chết (stalled) → cho viết lại để thoát ca kẹt", () => {
    expect(canRewriteLifeStory({ ...queued, slimRewriting: true, pendingAssetCleanup: true, rewriteProgress: "stalled" })).toBe(true);
  });
});

describe("videoToolCommand", () => {
  it("tạo đúng lệnh pipeline cho từng công cụ", () => {
    expect(videoToolCommand("requc", 12, 7)).toBe("requc:12");
    expect(videoToolCommand("lifethumbs", 12, 7)).toBe("lifethumbs:12");
    expect(videoToolCommand("retitle", 12, 7)).toBe("retitle:12");
  });

  it("bỏ khoá và dựng lại không có lệnh pipeline (đi đường riêng)", () => {
    expect(videoToolCommand("unlock", 12, 7)).toBeNull();
    expect(videoToolCommand("rerender", 12, 7)).toBeNull();
  });

  it("chấm lại kịch bản dùng id chương, viết lại truyện ép cả video đã dựng dở (!id video)", () => {
    expect(videoToolCommand("doctorscore", 12, 7)).toBe("doctorscore:7");
    expect(videoToolCommand("liferewrite", 12, 7)).toBe("liferewrite:!12");
    expect(videoToolCommand("lifecleanup", 12, 7)).toBe("lifecleanup:12");
  });
});

describe("actionsRunsUrl", () => {
  it("ghép link Actions từ GH_REPO", () => {
    expect(actionsRunsUrl("owner/repo")).toBe("https://github.com/owner/repo/actions");
  });

  it("thiếu hoặc sai định dạng repo thì không có link", () => {
    expect(actionsRunsUrl(undefined)).toBeNull();
    expect(actionsRunsUrl("owner/repo/../x")).toBeNull();
  });
});

describe("scoreVerdict", () => {
  it("điểm đạt ngưỡng thì đạt, thấp hơn thì chưa đạt", () => {
    expect(scoreVerdict(95, 95)).toBe("ok");
    expect(scoreVerdict(94.9, 95)).toBe("bad");
  });

  it("chưa có điểm hoặc không có ngưỡng thì không kết luận", () => {
    expect(scoreVerdict(null, 95)).toBe("none");
    expect(scoreVerdict(80, null)).toBe("none");
  });
});

describe("passVerdictView", () => {
  it("đạt/chưa đạt theo ngưỡng, không ngưỡng hoặc chưa có điểm thì không có nhãn", () => {
    expect(passVerdictView(90, 90)).toEqual({ tone: "ok", label: "Đạt" });
    expect(passVerdictView(89, 90)).toEqual({ tone: "bad", label: "Chưa đạt" });
    expect(passVerdictView(90, null)).toBeNull();
    expect(passVerdictView(null, 90)).toBeNull();
  });
});

describe("pendingCleanupView — trạng thái video còn cờ dọn ảnh cũ", () => {
  const pending = { status: "queued", youtubeVideoId: null, pendingAssetCleanup: true, life: true } as const;

  it("không cờ → none", () => {
    expect(pendingCleanupView({ ...pending, pendingAssetCleanup: false, rewriteProgress: "finished" })).toBe("none");
  });
  it("queued chuyện đời chưa đăng → theo tiến độ viết; không rõ tiến độ coi là đang chạy", () => {
    expect(pendingCleanupView({ ...pending, rewriteProgress: "finished" })).toBe("finished");
    expect(pendingCleanupView({ ...pending, rewriteProgress: "stalled" })).toBe("stalled");
    expect(pendingCleanupView({ ...pending, rewriteProgress: "running" })).toBe("running");
    expect(pendingCleanupView({ ...pending, rewriteProgress: null })).toBe("running");
  });
  it("không queued hoặc đã đăng hoặc không phải chuyện đời → orphan (cờ treo)", () => {
    expect(pendingCleanupView({ ...pending, status: "ready", rewriteProgress: "finished" })).toBe("orphan");
    expect(pendingCleanupView({ ...pending, youtubeVideoId: "abc", rewriteProgress: "finished" })).toBe("orphan");
    expect(pendingCleanupView({ ...pending, life: false, rewriteProgress: "finished" })).toBe("orphan");
  });
});

describe("toolNeedsAi — dọn ảnh cũ và bỏ khoá không dùng AI nên không bị chặn khi AI tạm dừng", () => {
  it("chỉ lifecleanup và unlock không cần AI", () => {
    expect(toolNeedsAi("lifecleanup")).toBe(false);
    expect(toolNeedsAi("unlock")).toBe(false);
    expect(toolNeedsAi("liferewrite")).toBe(true);
    expect(toolNeedsAi("requc")).toBe(true);
  });
});
