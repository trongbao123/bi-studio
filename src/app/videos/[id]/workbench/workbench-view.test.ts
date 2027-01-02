import { describe, expect, it, vi } from "vitest";
import { VideoPhase } from "@/lib/story-flow/enums/VideoPhase.enum";
import type { VideoDetail } from "../load-video-detail";
import { describeWorkbenchView } from "./workbench-view";

vi.mock("@/components/studio-cards", () => ({ videoTitle: () => "Tập thử" }));
vi.mock("../timeline/step-strip", () => ({ pipelineRefreshMs: () => null, runningFraction: () => null, runningLine: () => null, stepStrip: () => [] }));
vi.mock("./video-cards", () => ({ playerSourceOf: () => null }));
vi.mock("../video-detail", () => ({ describeOwnerBox: () => ({}), describeQcRows: () => [] }));

/**
 * Chi tiết video tối thiểu cho xưởng.
 *
 * @param thumbnailId - Id ảnh bìa trên release, null khi chưa có.
 * @returns Chi tiết đủ trường mà hàm đổi dữ liệu đọc.
 */
function detailWith(thumbnailId: number | null): VideoDetail {
  const card = { id: 12, chapterNo: 1, chapterTitle: "Mở đầu", channel: null, status: "awaiting_approval", hasThumb: false };
  const panel = { card, longAssetId: 81, thumbnailId, chapterId: 3, metadataIssues: [], updatedAt: new Date(0) };

  return { panel, phase: VideoPhase.Review, now: new Date(0), qc: null, progress: null } as unknown as VideoDetail;
}

describe("describeWorkbenchView", () => {
  it("AC-12 [YC-3] đưa id bìa đang hiện sang xưởng", () => {
    expect(describeWorkbenchView(detailWith(22)).view.thumbnailId).toBe(22);
  });

  it("video chưa có bìa thì id bìa là null", () => {
    expect(describeWorkbenchView(detailWith(null)).view.thumbnailId).toBeNull();
  });
});
