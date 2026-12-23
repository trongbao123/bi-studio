import { describe, expect, it } from "vitest";
import { describeStoryFlow } from "./flow";

const video = { id: 7, status: "queued" as const, uploadStatus: "none" as const, error: null, uploadError: null, youtubeVideoId: null, publishAt: null, hasExport: false };
const input = (webText: { step: number; job: string; lastError: string } | null) => ({
  chapterId: 3, chapterStatus: "approved" as const, hasContent: true, video: { ...video, webText }, isWebWriting: false, now: new Date("2026-12-23T00:00:00Z"),
});

describe("AC-10 trạng thái chờ chữ", () => {
  it.each([["seo", "viết tiêu đề"], ["fact-check", "kiểm định"]])("bước %s nêu việc đang chờ và cần mở Chrome", (job, label) => {
    const flow = describeStoryFlow(input({ step: 3, job, lastError: "ChatGPT hết lượt" }));
    expect(flow.waitingForWebText).toBe(true);
    expect(flow.reason).toContain(label);
    expect(flow.reason).toContain("lượt 3");
    expect(flow.reason).toContain("Chrome");
    expect(flow.reason).toContain("ChatGPT hết lượt");
  });

  it("không chờ thì như cũ", () => {
    expect(describeStoryFlow(input(null)).stateLabel).toBe("Đang dựng");
  });
});
