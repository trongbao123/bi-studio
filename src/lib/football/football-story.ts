import { DETECTIVE_PIPELINE_MESSAGE, isDetectiveStory } from "@/lib/detective/detective-story";
import { HISTORY_GENRE_NAME } from "@/lib/story/constants/listen-speed.constant";

/** Khoá kênh YouTube của bộ bóng đá. */
export const FOOTBALL_CHANNEL_KEY = "bong-da";

/** Thể loại của bộ bóng đá. */
export const FOOTBALL_GENRE = "Bóng đá";

/** Câu báo khi một đường chung (web hoặc vòng tự động) đụng bộ bóng đá. */
export const FOOTBALL_PIPELINE_MESSAGE = "Kênh bóng đá có pipeline riêng — luồng truyện chung không viết hay dựng cho kênh này.";

/** Phần của bộ truyện đủ để nhận pipeline; hàng đọc thiếu cột thì cột đó không tính. */
export type StoryOwner = Partial<Record<"genre" | "channel", string | null>>;

/**
 * Bộ thuộc kênh bóng đá. Xét cả khoá kênh lẫn thể loại: bộ truyện thường lỡ gắn vào kênh bóng đá cũng không được vòng chung sản xuất.
 * @param story - bộ truyện hoặc hàng đọc có thể loại/kênh
 * @returns true nếu phải để pipeline bóng đá lo
 */
export const isFootballStory = (story: StoryOwner | null | undefined) =>
  story?.channel === FOOTBALL_CHANNEL_KEY || story?.genre === FOOTBALL_GENRE;

/**
 * Câu báo của bộ có bộ dựng riêng (bóng đá, trinh thám), không dùng `render.ts`.
 * @param story - bộ truyện
 * @returns câu báo cho chủ kênh, null khi bộ dựng bằng đường chung
 */
export function ownRendererMessage(story: StoryOwner | null | undefined): string | null {
  if (isFootballStory(story)) {
    return FOOTBALL_PIPELINE_MESSAGE;
  }

  return isDetectiveStory(story) ? DETECTIVE_PIPELINE_MESSAGE : null;
}

/**
 * Bộ có bộ dựng riêng: vòng dựng chung và nút "Dựng lại" không được đụng.
 * @param story - bộ truyện
 * @returns true nếu bộ là bóng đá hoặc trinh thám
 */
export const hasOwnRenderer = (story: StoryOwner | null | undefined) => ownRendererMessage(story) !== null;

/**
 * Bộ có pipeline riêng (lịch sử, bóng đá, trinh thám): vòng chung không được viết, dựng hay gộp.
 * @param story - bộ truyện
 * @returns true nếu vòng chung phải bỏ qua
 */
export const hasDedicatedPipeline = (story: StoryOwner | null | undefined) =>
  story?.genre === HISTORY_GENRE_NAME || hasOwnRenderer(story);

/**
 * Chặn luồng viết chung với bộ không viết bằng nó.
 * @param story - bộ truyện sắp viết
 * @returns chính bộ đó khi được phép viết
 * @throws Error khi bộ thuộc kênh bóng đá hoặc trinh thám
 */
export function assertCommonWriting<Story extends StoryOwner>(story: Story): Story {
  const blockedMessage = ownRendererMessage(story);
  if (blockedMessage) {
    throw new Error(blockedMessage);
  }

  return story;
}

/**
 * Lọc danh sách bộ xuống những bộ vòng chung được sản xuất.
 * @param list - bộ truyện đang xét
 * @returns bộ không có pipeline riêng, giữ thứ tự
 */
export const sharedPipelineSeries = <Story extends StoryOwner>(list: Story[]) => list.filter((story) => !hasDedicatedPipeline(story));
