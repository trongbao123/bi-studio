import { HISTORY_REPURPOSED_MESSAGE, FOOTBALL_PUBLISH_EXPIRED_MESSAGE } from "@/lib/football/constants/publication.constant";
import { FOOTBALL_CHANNEL_KEY, isFootballStory } from "@/lib/football/football-story";
import { isHistoryStory } from "@/lib/story/history";
import { getYoutubeAuth } from "@/lib/youtube";
import { isFootballEditionExpired } from "./football-edition";

/** Phần của video đủ để xét có được duyệt hay đăng không. */
export interface PublicationTarget {
  /** Chương của video. */
  chapterId: number;
  /** Thể loại bộ truyện. */
  genre: string;
  /** Khoá kênh của bộ truyện. */
  channel: string;
}

async function channelRepurposed(channel: string): Promise<boolean> {
  const football = await getYoutubeAuth(FOOTBALL_CHANNEL_KEY);
  if (!football?.channelId) {
    return false;
  }

  const own = await getYoutubeAuth(channel);
  const ownId = own?.channelId;

  return !ownId || ownId === football.channelId;
}

/**
 * Lý do chặn duyệt và đăng theo nội dung: bản tin quá hạn, hoặc video lịch sử trên kênh đã đổi sang bóng đá.
 * Mọi đường duyệt và đăng phải hỏi hàm này.
 * @param target - chương và bộ truyện của video
 * @returns câu báo cho chủ kênh, null khi được đi tiếp
 */
export async function publicationBlockReason({ chapterId, genre, channel }: PublicationTarget): Promise<string | null> {
  if (isFootballStory({ genre, channel })) {
    const expired = await isFootballEditionExpired({ chapterId });

    return expired ? FOOTBALL_PUBLISH_EXPIRED_MESSAGE : null;
  }

  const repurposed = isHistoryStory({ genre }) && (await channelRepurposed(channel));

  return repurposed ? HISTORY_REPURPOSED_MESSAGE : null;
}

/**
 * Như `publicationBlockReason` nhưng ném câu báo.
 * @param target - chương và bộ truyện của video
 * @throws Error khi video không được duyệt hay đăng
 */
export async function assertPublishable(target: PublicationTarget): Promise<void> {
  const blockReason = await publicationBlockReason(target);
  if (blockReason) {
    throw new Error(blockReason);
  }
}
