import type { VideoCard } from "@/lib/studio";
import { youtubeIdOf } from "./hub-row";

/** Nút chính dạng liên kết của khung chi tiết. */
export interface PanelMainLink {
  /** Nơi mở. */
  href: string;
  /** Chữ trên nút. */
  label: string;
  /** Mở ở trang ngoài. */
  isExternal: boolean;
}

/** Đầu vào chọn nút chính. */
export interface PanelMainInput {
  /** Thẻ video. */
  video: Pick<VideoCard, "id" | "status" | "youtubeVideoId" | "youtubeShortId">;
  /** Chương của video. */
  chapterId: number;
  /** Chương sửa được ngay trên trang chương. */
  isEditable: boolean;
  /** Bị giữ ở khâu kịch bản. */
  isScriptHeld: boolean;
  /** Cụm nút đã có một nút chính. */
  hasActionMain: boolean;
}

/**
 * Bảo đảm khung chi tiết luôn có đúng một nút chính.
 * @param input - video, chương và nút chính đã có
 * @returns liên kết chính, null khi cụm nút đã có nút chính
 */
export function panelMainLink({ video, chapterId, isEditable, isScriptHeld, hasActionMain }: PanelMainInput): PanelMainLink | null {
  const youtubeId = youtubeIdOf(video);
  if (youtubeId) {
    return { href: `https://studio.youtube.com/video/${youtubeId}/edit`, label: "Mở YouTube Studio", isExternal: true };
  }

  if (isEditable) {
    return { href: `/chapters/${chapterId}#edit-held`, label: "Sửa chương và dựng lại", isExternal: false };
  }

  if (isScriptHeld) {
    return { href: `/chapters/${chapterId}`, label: "Mở chương để sửa", isExternal: false };
  }

  return hasActionMain ? null : { href: `/videos/${video.id}`, label: "Xem tiến trình", isExternal: false };
}
