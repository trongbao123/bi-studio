import { hasOwnRenderer, isFootballStory } from "@/lib/football/football-story";
import type { VideoPanelData } from "@/lib/studio";
import { canOwnerApprove, REVIEW_STATUSES } from "@/lib/video-review";
import { readFootballReviews } from "@/../pipeline/football-review";
import { FAILED_UPLOAD_STATUS, REPUBLISH_VIDEO_STATUS } from "./[id]/constants/video-detail.constant";

/**
 * Việc panel được mời chủ kênh làm, khớp với những gì server nhận.
 * @param panel - dữ liệu panel của video
 * @returns bản tin bóng đá nếu có cùng các cờ hiện nút
 */
export async function decidePanelActions(panel: VideoPanelData) {
  const { card: video, longAssetId, editableChapter } = panel;
  const owner = { genre: panel.genre, channel: video.channel };
  const football = isFootballStory(owner);
  const reviews = football ? await readFootballReviews([video.id]) : null;
  const review = reviews?.get(video.id) ?? null;
  const expired = review?.expired ?? false;
  const reviewable = Boolean(longAssetId) && canOwnerApprove(video);
  const canApprove = reviewable && !expired;
  const discards = football && reviewable;
  const published = Boolean(video.youtubeVideoId);
  const failedUpload = video.status === REPUBLISH_VIDEO_STATUS && video.uploadStatus === FAILED_UPLOAD_STATUS;
  const canRepublish = failedUpload && !published && !expired;
  const awaitsOwner = REVIEW_STATUSES.includes(video.status);
  const rewritable = !hasOwnRenderer(owner) && !editableChapter && !video.compilation;
  const offersFeedback = awaitsOwner && rewritable;

  return { owner, review, canApprove, discards, canRepublish, offersFeedback, published };
}
