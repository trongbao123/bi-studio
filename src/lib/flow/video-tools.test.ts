import { describe, expect, it } from "vitest";
import { actionsRunsUrl, availableVideoTools, canQuickRerender, passVerdictView, scoreVerdict, videoToolCommand, type VideoToolInput } from "./video-tools";

const base: VideoToolInput = { hasExport: true, status: "awaiting_approval", uploadStatus: "none", youtubeVideoId: null, slimRewriting: false, life: true };

describe("availableVideoTools", () => {
  it("video chờ duyệt chuyện đời: đủ chấm QC lại, dựng lại, thumbnail, tiêu đề", () => {
    expect(availableVideoTools(base)).toEqual(["requc", "rerender", "lifethumbs", "retitle", "doctorscore"]);
  });

  it("video đang bị khoá viết lại thì không có công cụ nào (chỉ đọc)", () => {
    expect(availableVideoTools({ ...base, slimRewriting: true, status: "queued" })).toEqual([]);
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
    expect(availableVideoTools({ ...base, status: "queued" })).toEqual(["rerender", "lifethumbs", "retitle", "doctorscore"]);
  });
});

describe("videoToolCommand", () => {
  it("tạo đúng lệnh pipeline cho từng công cụ", () => {
    expect(videoToolCommand("requc", 12, 7)).toBe("requc:12");
    expect(videoToolCommand("lifethumbs", 12, 7)).toBe("lifethumbs:12");
    expect(videoToolCommand("retitle", 12, 7)).toBe("retitle:12");
  });

  it("dựng lại không có lệnh pipeline (đi đường riêng)", () => {
    expect(videoToolCommand("rerender", 12, 7)).toBeNull();
  });

  it("chấm lại kịch bản dùng id chương", () => {
    expect(videoToolCommand("doctorscore", 12, 7)).toBe("doctorscore:7");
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


describe("canQuickRerender — nút Render lại ở thanh trên màn flow", () => {
  it("hiện cho video lỗi/sẵn sàng/chờ dựng, hoặc đang dựng nhưng treo (stale)", () => {
    expect(canQuickRerender({ status: "failed", slimRewriting: false }, false)).toBe(true);
    expect(canQuickRerender({ status: "ready", slimRewriting: false }, false)).toBe(true);
    expect(canQuickRerender({ status: "queued", slimRewriting: false }, false)).toBe(true);
    expect(canQuickRerender({ status: "rendering", slimRewriting: false }, true)).toBe(true);
    expect(canQuickRerender({ status: "rendering", slimRewriting: false }, false)).toBe(false);
    expect(canQuickRerender({ status: "published", slimRewriting: false }, false)).toBe(false);
  });

  it("video đang bị khoá viết lại thì chỉ đọc: không bao giờ hiện, kể cả khi treo", () => {
    expect(canQuickRerender({ status: "queued", slimRewriting: true }, false)).toBe(false);
    expect(canQuickRerender({ status: "failed", slimRewriting: true }, true)).toBe(false);
  });
});

describe("video đang bị khoá viết lại chỉ đọc ở mọi công cụ", () => {
  it.each(["queued", "ready", "failed", "held", "awaiting_approval"] as const)("%s + khoá → không có công cụ nào, kể cả dựng lại", (status) => {
    expect(availableVideoTools({ ...base, status, slimRewriting: true })).toEqual([]);
  });
});

it.each(["held", "awaiting_approval"] as const)("AC-7 không chấm lại %s khi chưa có bản xuất", status => {
  expect(availableVideoTools({ ...base, status, hasExport: false })).not.toContain("requc");
});
