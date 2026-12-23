/** Thẻ video mẫu cho test và harness chụp trạng thái. */
import type { HubCard } from "@/lib/studio";

/**
 * @param change - khoá muốn đổi so với thẻ mẫu
 * @returns thẻ video đầy đủ
 */
export function hubCard(change: Partial<HubCard> = {}): HubCard {
  return {
    id: 1,
    status: "queued",
    uploadStatus: "none",
    error: null,
    durationSec: null,
    publishAt: null,
    hasThumb: false,
    thumbFile: "thumbnail.jpg",
    thumbVersion: null,
    ytThumb: null,
    ytPrivacy: null,
    chapterNo: 40,
    chapterTitle: "Hai con trai đẩy lượt nuôi mẹ",
    seriesTitle: "Chuyện Đời Lắng Đọng",
    compilation: null,
    internal: false,
    shortClip: null,
    live: null,
    pct: null,
    youtubeVideoId: null,
    youtubeShortId: null,
    channel: "chuyen-doi",
    seriesId: 1,
    isAutopilot: true,
    publishTitle: null,
    thumbText: null,
    hasExport: false,
    metadataPending: false,
    ...change,
  };
}
