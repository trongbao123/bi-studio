import type { StoryRow } from "@/lib/story-flow/board";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import type { StoryFlow } from "@/lib/story-flow/flow";

/** Giờ chuẩn của mọi test: Thứ Hai 21/12/2026 20:00 giờ Việt Nam. */
export const NOW = new Date("2026-12-21T13:00:00Z");

/** Số mili giây một giờ. */
export const HOUR_MS = 3_600_000;

/** Số mili giây một ngày. */
export const DAY_MS = 86_400_000;

/**
 * Hàng bảng mẫu với vòng đời và trường tuỳ chỉnh.
 * @param flow - phần vòng đời khác mặc định
 * @param row - phần hàng khác mặc định
 * @returns hàng bảng
 */
export function rowOf(flow: Partial<StoryFlow> = {}, row: Partial<StoryRow> = {}): StoryRow {
  const baseFlow: StoryFlow = {
    stage: StoryStage.ReviewVideo, state: StageState.Waiting, stateLabel: "Chờ duyệt", reason: "Video đã dựng xong, chờ bạn xem và duyệt.",
    action: { label: "Xem và duyệt", href: "/videos/7" }, urgency: Urgency.Yours, isOverdue: false, doneStages: [], waitingForWebArt: false, publishAt: null,
  };

  return {
    chapterId: 1, chapterNo: 37, title: "Chương mẫu", seriesId: 1, seriesTitle: "s", channel: "chuyen-doi", channelLabel: "Chuyện Đời Lắng Đọng",
    words: 0, videoId: 7, durationSec: null, youtubeVideoId: null, cover: null, flow: { ...baseFlow, ...flow }, updatedAt: NOW, ...row,
  };
}
