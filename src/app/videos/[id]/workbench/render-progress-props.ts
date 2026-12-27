import { LIVE_SLOW_REFRESH_MS } from "../timeline/constants/timeline.constant";
import type { VideoDetail } from "../load-video-detail";
import { FAILED_STATUS } from "./constants/render-progress.constant";
import { workbenchSubtitle } from "./build-detail-view";
import { describeRenderProgress } from "./render-progress-view";
import type { RenderProgressScreenProps } from "./render-progress-screen";
import { narrationUrlOf } from "./stage-model";
import { describeWorkbenchView } from "./workbench-view";

/**
 * Đổi chi tiết video thành dữ liệu của màn tiến độ.
 *
 * @param input - Chi tiết video do `loadVideoDetail` gom và đường tải bản cũ (null khi không có).
 * @returns Dữ liệu truyền sang client.
 */
export function renderProgressProps({ detail, downloadHref }: { detail: VideoDetail; downloadHref: string | null }): RenderProgressScreenProps {
  const { panel, progress, assets, webImages, approval, now } = detail;
  const { card, longAssetId, updatedAt } = panel;
  const { view: workbench } = describeWorkbenchView(detail);
  const view = describeRenderProgress({
    videoId: card.id, status: card.status, updatedAt, now, progress, assets, webImages, approval,
    failureText: workbench.failureText, holdReason: card.error,
  });
  const isFailed = card.status === FAILED_STATUS;
  const refreshMs = isFailed ? null : workbench.refreshMs ?? LIVE_SLOW_REFRESH_MS;
  const subtitle = workbenchSubtitle({ channel: workbench.channel, chapterNo: workbench.chapterNo, videoId: card.id, savedLabel: null });
  const narrationUrl = narrationUrlOf({ videoId: card.id, assets });

  return {
    videoId: card.id, title: workbench.title, subtitle, view, refreshMs, assetId: longAssetId, downloadHref, narrationUrl,
    chapterHref: workbench.chapterHref, scriptWords: detail.scriptWords, canRerender: detail.canRerender, editChapterHref: detail.editChapterHref,
  };
}
