// Video dài cũ đã công khai từ trước khi có QC bản xuất: được bù Short mà không đòi QC của chính bản dài.
import type { VideoMeta } from "@/db/schema";

type Companion = NonNullable<VideoMeta["companionShort"]>;
type CompanionClip = NonNullable<Companion["clips"]>[number];

export interface LegacyParent {
  youtubeVideoId: string | null;
  meta: Pick<VideoMeta, "yt"> | null;
}

/** Chờ thêm chừng này sau giờ hẹn đăng rồi mới bình luận (YouTube cần vài phút để chuyển sang công khai). */
const PUBLIC_GRACE_MS = 5 * 60_000;

/**
 * Bỏ cổng QC bản dài CHỈ khi companion mang cờ legacyPublic, video gốc đúng là bản đang chạy trên YouTube
 * và đồng bộ YouTube xác nhận privacy = "public". Thiếu bất kỳ điều kiện nào → vẫn đi cổng QC như video mới.
 */
export function skipsParentReview(companion: Pick<Companion, "legacyPublic" | "youtubeId">, parent: LegacyParent): boolean {
  if (!companion.legacyPublic) return false;
  if (!parent.youtubeVideoId || parent.youtubeVideoId !== companion.youtubeId) return false;
  return parent.meta?.yt?.privacy === "public";
}

/** Short bù đã lên YouTube, tới giờ công khai, chưa có bình luận link bản dài. Chỉ áp dụng cho companion legacyPublic. */
export function clipsAwaitingLinkComment(companion: Companion | undefined, now: Date): { index: number; clip: CompanionClip }[] {
  if (!companion?.legacyPublic) return [];
  return (companion.clips ?? []).flatMap((clip, index) => {
    if (clip.status !== "published" || !clip.youtubeId || clip.commentedAt || !clip.publishAt) return [];
    return Date.parse(clip.publishAt) + PUBLIC_GRACE_MS <= now.getTime() ? [{ index, clip }] : [];
  });
}

/** Bình luận đăng dưới Short bù, dẫn về bản dài. */
export const longVideoLinkComment = (youtubeId: string) => `Nghe trọn câu chuyện ở đây 👉 https://youtu.be/${youtubeId}`;
