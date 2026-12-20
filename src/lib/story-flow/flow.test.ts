import { WEB_ARTIST_USER_HINT } from "@/lib/web-artist/constants/web-artist.constant";
import { describe, expect, it } from "vitest";
import { StageState } from "./enums/StageState.enum";
import { StoryStage } from "./enums/StoryStage.enum";
import { Urgency } from "./enums/Urgency.enum";
import { describeStoryFlow, type StoryFlowInput } from "./flow";

const NOW = new Date("2026-12-19T05:00:00Z");

/**
 * Chương mẫu kèm phần ghi đè.
 * @param patch - trường cần đổi
 * @returns đầu vào
 */
function chapter(patch: Partial<StoryFlowInput>): StoryFlowInput {
  return { chapterId: 40, chapterStatus: "outline", hasContent: false, video: null, isWebWriting: false, now: NOW, ...patch };
}

/**
 * Video mẫu kèm phần ghi đè.
 * @param patch - trường cần đổi
 * @returns video
 */
function video(patch: Partial<NonNullable<StoryFlowInput["video"]>>): NonNullable<StoryFlowInput["video"]> {
  return { id: 10129, status: "queued", uploadStatus: "none", error: null, uploadError: null, youtubeVideoId: null, publishAt: null, hasExport: true, ...patch };
}

describe("story flow — chương chưa có video", () => {
  it("AC-F1 chương mới có dàn ý chờ máy viết — không tính là việc của chủ kênh, vẫn có nút Viết ngay", () => {
    const flow = describeStoryFlow(chapter({}));

    expect(flow.stage).toBe(StoryStage.Write);
    expect(flow.state).toBe(StageState.Todo);
    expect(flow.action?.label).toBe("Viết ngay");
    expect(flow.urgency).toBe(Urgency.Machine);
  });

  it("AC-F2 chương còn trạng thái dàn ý nhưng đã có truyện thì chờ duyệt, không bảo viết lại", () => {
    const flow = describeStoryFlow(chapter({ hasContent: true }));

    expect(flow.stage).toBe(StoryStage.ReviewStory);
    expect(flow.action?.label).toBe("Đọc và duyệt");
  });

  it("AC-F1 extension đang viết thì là việc của máy, không có nút", () => {
    const flow = describeStoryFlow(chapter({ isWebWriting: true }));

    expect(flow.state).toBe(StageState.Running);
    expect(flow.action).toBeNull();
    expect(flow.urgency).toBe(Urgency.Machine);
  });

  it("AC-F2 truyện viết xong chờ duyệt, nút Đọc và duyệt mở trang chương", () => {
    const flow = describeStoryFlow(chapter({ chapterStatus: "draft", hasContent: true }));

    expect(flow.stage).toBe(StoryStage.ReviewStory);
    expect(flow.state).toBe(StageState.Waiting);
    expect(flow.action).toEqual({ label: "Đọc và duyệt", href: "/chapters/40" });
  });

  it("AC-F3 truyện đã duyệt mà chưa có video thì máy sắp dựng", () => {
    const flow = describeStoryFlow(chapter({ chapterStatus: "approved", hasContent: true }));

    expect(flow.stage).toBe(StoryStage.Render);
    expect(flow.state).toBe(StageState.Running);
  });
});

describe("story flow — có video", () => {
  const approved = { chapterStatus: "approved" as const, hasContent: true };

  it("AC-F3 video đang dựng là việc của máy", () => {
    const flow = describeStoryFlow(chapter({ ...approved, video: video({ status: "rendering" }) }));

    expect(flow.stage).toBe(StoryStage.Render);
    expect(flow.urgency).toBe(Urgency.Machine);
  });

  it("AC-F4 dựng lỗi vì Codex hết phiên thì gấp, lý do bằng lời, nút đăng nhập lại", () => {
    const error = "codex (gói) đăng nhập hết hạn — 401";
    const flow = describeStoryFlow(chapter({ ...approved, video: video({ status: "failed", error }) }));

    expect(flow.stage).toBe(StoryStage.Render);
    expect(flow.state).toBe(StageState.Blocked);
    expect(flow.urgency).toBe(Urgency.Urgent);
    expect(flow.reason).toContain("Codex");
    expect(flow.reason).not.toContain("401");
    expect(flow.reason).not.toMatch(/secret|AUTH_JSON/);
    expect(flow.action?.label).toBe("Đăng nhập lại Codex");
  });

  it("AC-F4 lỗi khác thì nút Xem lỗi mở trang video", () => {
    const flow = describeStoryFlow(chapter({ ...approved, video: video({ status: "failed", error: "ffmpeg lỗi: exit 1" }) }));

    expect(flow.action).toEqual({ label: "Xem lỗi", href: "/videos/10129" });
  });

  it("AC-F5 QC giữ lại thì chờ duyệt video, không lộ chữ kỹ thuật", () => {
    const error = "QC: held — điểm 91.733333 — visualMatch: lệch";
    const flow = describeStoryFlow(chapter({ ...approved, video: video({ status: "held", error }) }));

    expect(flow.stage).toBe(StoryStage.ReviewVideo);
    expect(flow.state).toBe(StageState.Waiting);
    expect(flow.reason).not.toMatch(/QC:|held|visualMatch/);
    expect(flow.action).toEqual({ label: "Xem và duyệt", href: "/videos/10129" });
  });

  it("AC-F5 chờ duyệt đã quá giờ hẹn đăng thì gấp", () => {
    const publishAt = new Date("2026-12-19T04:00:00Z");
    const flow = describeStoryFlow(chapter({ ...approved, video: video({ status: "awaiting_approval", publishAt }) }));

    expect(flow.urgency).toBe(Urgency.Urgent);
    expect(flow.isOverdue).toBe(true);
  });

  it("AC-F5 chờ duyệt chưa tới giờ hẹn thì là việc của chủ kênh", () => {
    const publishAt = new Date("2026-12-19T12:00:00Z");
    const flow = describeStoryFlow(chapter({ ...approved, video: video({ status: "awaiting_approval", publishAt }) }));

    expect(flow.urgency).toBe(Urgency.Yours);
    expect(flow.isOverdue).toBe(false);
  });

  it("AC-F6 đã hẹn đăng là việc của máy ở bước Đăng", () => {
    const publishAt = new Date("2026-12-19T12:00:00Z");
    const flow = describeStoryFlow(chapter({ ...approved, video: video({ status: "ready", uploadStatus: "scheduled", publishAt }) }));

    expect(flow.stage).toBe(StoryStage.Publish);
    expect(flow.urgency).toBe(Urgency.Machine);
  });

  it("AC-F6 đăng lỗi thì gấp ở bước Đăng", () => {
    const flow = describeStoryFlow(chapter({ ...approved, video: video({ status: "ready", uploadStatus: "failed", uploadError: "Upload YouTube lỗi: 403" }) }));

    expect(flow.stage).toBe(StoryStage.Publish);
    expect(flow.state).toBe(StageState.Blocked);
    expect(flow.urgency).toBe(Urgency.Urgent);
  });

  it("AC-F7 đã đăng thì xong cả vòng, nút Mở trên YouTube", () => {
    const flow = describeStoryFlow(chapter({ ...approved, video: video({ status: "published", youtubeVideoId: "abc123" }) }));

    expect(flow.state).toBe(StageState.Done);
    expect(flow.urgency).toBe(Urgency.Done);
    expect(flow.action).toEqual({ label: "Mở trên YouTube", href: "https://www.youtube.com/watch?v=abc123" });
  });

  it("AC-F8 thứ tự bước: các bước trước bước đang dừng là đã xong", () => {
    const flow = describeStoryFlow(chapter({ ...approved, video: video({ status: "held" }) }));

    expect(flow.doneStages).toEqual([StoryStage.Outline, StoryStage.Write, StoryStage.ReviewStory, StoryStage.Render]);
  });

  it("AC-F9 video bị giữ riêng tư (failed, còn mã YouTube) không tính là đã đăng", () => {
    const flow = describeStoryFlow(chapter({ ...approved, video: video({ status: "failed", youtubeVideoId: "abc", error: "ffmpeg lỗi: exit 1" }) }));

    expect(flow.state).not.toBe(StageState.Done);
    expect(flow.stage).toBe(StoryStage.Render);
  });

  it("AC-F9 chương bị trả về nháp thì bước duyệt truyện thắng video cũ chưa đăng", () => {
    const flow = describeStoryFlow(chapter({ chapterStatus: "draft", hasContent: true, video: video({ status: "failed", youtubeVideoId: "abc" }) }));

    expect(flow.stage).toBe(StoryStage.ReviewStory);
    expect(flow.action?.label).toBe("Đọc và duyệt");
  });

  it("AC-F10 video bị giữ mà chưa có bản dựng thì phải sửa chương rồi dựng lại, không bảo xem và duyệt", () => {
    const flow = describeStoryFlow(chapter({ ...approved, video: video({ status: "held", hasExport: false }) }));

    expect(flow.stage).toBe(StoryStage.Render);
    expect(flow.action).toEqual({ label: "Sửa chương và dựng lại", href: "/chapters/40#edit-held" });
    expect(flow.reason).not.toContain("dựng xong");
  });

  it("AC-F11 video failed vì QC chờ duyệt vẫn là chờ chủ kênh duyệt", () => {
    const flow = describeStoryFlow(chapter({ ...approved, video: video({ status: "failed", error: "QC: approval needed" }) }));

    expect(flow.stage).toBe(StoryStage.ReviewVideo);
    expect(flow.state).toBe(StageState.Waiting);
  });

  it("AC-F12 đã đăng mà không có mã YouTube thì không có nút mở YouTube rỗng", () => {
    const flow = describeStoryFlow(chapter({ ...approved, video: video({ status: "published", youtubeVideoId: null }) }));

    expect(flow.state).toBe(StageState.Done);
    expect(flow.action).toBeNull();
  });
});

describe("story flow — chờ vẽ ảnh trên trình duyệt", () => {
  const approved = (patch: Partial<NonNullable<StoryFlowInput["video"]>>) => chapter({ chapterStatus: "approved", hasContent: true, video: video(patch) });

  it("AC-7 video đang chờ extension vẽ → bước Dựng, 'Chờ vẽ ảnh', hiện x/N và hướng dẫn mở extension", () => {
    const flow = describeStoryFlow(approved({ hasExport: false, webArt: { done: 12, total: 70 } }));

    expect(flow.stage).toBe(StoryStage.Render);
    expect(flow.stateLabel).toBe("Chờ vẽ ảnh");
    expect(flow.reason).toContain("Đã có 12/70 ảnh");
    expect(flow.reason).not.toContain("Chờ vẽ ảnh trên trình duyệt");
    expect(flow.reason).toContain(WEB_ARTIST_USER_HINT);
    expect(flow.urgency).toBe(Urgency.Yours);
    expect(flow.waitingForWebArt).toBe(true);
  });

  it("AC-7 không có hàng vẽ (null) hoặc đã đủ ảnh → vẫn là 'Đang dựng' như cũ", () => {
    const withoutQueue = describeStoryFlow(approved({ hasExport: false, webArt: null }));
    const complete = describeStoryFlow(approved({ hasExport: false, webArt: { done: 70, total: 70 } }));

    expect(withoutQueue.stateLabel).toBe("Đang dựng");
    expect(complete.stateLabel).toBe("Đang dựng");
    expect(complete.urgency).toBe(Urgency.Machine);
    expect(withoutQueue.waitingForWebArt).toBe(false);
    expect(complete.waitingForWebArt).toBe(false);
  });

  it("AC-7 video đã đăng thì hàng vẽ còn sót không đổi trạng thái", () => {
    const flow = describeStoryFlow(approved({ status: "published", youtubeVideoId: "abc", webArt: { done: 1, total: 2 } }));

    expect(flow.stateLabel).toBe("Đã đăng");
  });
});
