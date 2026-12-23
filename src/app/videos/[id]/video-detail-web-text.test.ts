import { describe, expect, it } from "vitest";
import { describeStoryFlow } from "@/lib/story-flow/flow";
import { VideoPhase } from "@/lib/story-flow/enums/VideoPhase.enum";
import { OwnerActionKind } from "./enums/OwnerActionKind.enum";
import { describeOwnerBox } from "./video-detail";

const now = new Date("2026-12-23T00:00:00Z");
const video = { id: 7, status: "queued" as const, uploadStatus: "none" as const, error: null, uploadError: null, youtubeVideoId: null, publishAt: null, hasExport: false, webText: { step: 1, job: "seo", lastError: "" } };
const flow = describeStoryFlow({ chapterId: 3, chapterStatus: "approved", hasContent: true, video, isWebWriting: false, now });

describe("AC-10 hộp Việc khi chờ chữ", () => {
  it("nêu đang chờ trình duyệt và có nút cho AI dòng lệnh làm ngay", () => {
    const box = describeOwnerBox({
      flow, phase: VideoPhase.Rendering, videoId: 7, chapterId: 3, hasExport: false, canApprove: false, canRerender: true,
      canRepublish: false, isLoginExpired: false, qcRows: [], editChapterHref: null, now,
    });

    expect(box.heading).toBe("Chờ chữ từ trình duyệt");
    expect(box.body).toContain("Chrome");
    expect(box.primary).toMatchObject({ kind: OwnerActionKind.CliText, lockedReason: null });
    expect(box.secondary).toBeNull();
  });
});
