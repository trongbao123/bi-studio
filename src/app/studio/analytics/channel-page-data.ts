import { channelOptions } from "@/lib/channel-filter";
import { MONETIZATION_GOAL_HOURS } from "@/lib/monetization";
import { MONETIZATION_GOAL_SUBS, readMonetizationSnapshot, withSubscribers, type MonetizationSnapshot } from "@/lib/monetization-snapshot";
import { ACTIVE_CHANNELS } from "@/lib/story-flow/board";
import { readVideoInsightsSnapshot, type VideoInsightsSnapshot } from "@/lib/video-insights-snapshot";
import { needsReconnect } from "@/lib/youtube";
import { readStatsSnapshot } from "@/lib/youtube-stats";
import { readPublicationDiagnoses, type PublicationDiagnosis, type PublicationRef } from "./analyst-report";
import { readPublishedEpisodes } from "./channel-page-episodes";
import { buildChannelPageModel, listPublications, type ActiveChannel, type ChannelPageModel, type EpisodeRow } from "./channel-page-model";

/**
 * Hai kênh đang chạy, theo thứ tự `ACTIVE_CHANNELS`; kênh đã dừng bị bỏ.
 * @returns kênh kèm id kênh YouTube
 */
async function readActiveChannels(): Promise<ActiveChannel[]> {
  const options = await channelOptions([...ACTIVE_CHANNELS]);

  return ACTIVE_CHANNELS.flatMap((key) => options.filter((option) => option.key === key));
}

/**
 * Khoá các kênh bị đánh dấu cần cấp lại quyền; đọc cờ lỗi thì coi như kênh không bị đánh dấu.
 * @param channels - kênh đang chạy
 * @returns khoá kênh bị đánh dấu
 */
async function readReconnectKeys(channels: ActiveChannel[]): Promise<string[]> {
  const checks = channels.map((channel) => needsReconnect(channel.key).catch(() => false));
  const flags = await Promise.all(checks);
  const flaggedChannels = channels.filter((_, index) => flags[index]);

  return flaggedChannels.map((channel) => channel.key);
}

/**
 * Số liệu kiếm tiền đã đồng bộ; đọc lỗi thì coi như rỗng để mỗi thẻ tự báo chưa có số.
 * @returns snapshot kiếm tiền, hoặc snapshot rỗng
 */
async function readMonetizationOrEmpty(): Promise<MonetizationSnapshot> {
  try {
    return await withSubscribers(await readMonetizationSnapshot());
  } catch (error) {
    console.warn("trang Kênh: không đọc được số liệu kiếm tiền", error);

    return { at: null, channels: {} };
  }
}

/**
 * Số đo giữ chân đã đồng bộ; đọc lỗi thì coi như rỗng.
 * @returns snapshot giữ chân, hoặc rỗng
 */
async function readInsightsOrEmpty(): Promise<VideoInsightsSnapshot> {
  try {
    return await readVideoInsightsSnapshot();
  } catch (error) {
    console.warn("trang Kênh: không đọc được số đo giữ chân", error);

    return {};
  }
}

/**
 * Nhận định của các bản đăng bằng một truy vấn; đọc lỗi thì bỏ nhận định.
 * @param episodes - tập đã đăng
 * @returns nhận định theo khoá bản đăng, hoặc rỗng
 */
async function readDiagnosesOrEmpty(episodes: EpisodeRow[]): Promise<Map<string, PublicationDiagnosis>> {
  const publications = listPublications(episodes);
  const refs: PublicationRef[] = publications.map((publication) => ({ channel: publication.channel, youtubeId: publication.id }));
  try {
    return await readPublicationDiagnoses(refs);
  } catch (error) {
    console.warn("trang Kênh: không đọc được nhận định", error);

    return new Map();
  }
}

/**
 * Đọc mọi nguồn của trang Kênh từ dữ liệu đã lưu (không gọi YouTube) rồi dựng dữ liệu hiển thị.
 * Nguồn phụ lỗi chỉ làm trống khối của nó; chỉ khi đọc danh sách video lỗi mới coi cả trang lỗi.
 * @returns dữ liệu trang; null khi không đọc được danh sách video (lỗi gốc ghi vào console.error)
 */
export async function loadChannelPage(): Promise<ChannelPageModel | null> {
  try {
    const channels = await readActiveChannels();
    const [reconnectKeys, snapshot, stats, insights, episodes] = await Promise.all([
      readReconnectKeys(channels), readMonetizationOrEmpty(), readStatsSnapshot(), readInsightsOrEmpty(), readPublishedEpisodes(),
    ]);
    const diagnoses = await readDiagnosesOrEmpty(episodes);
    const goals = { hours: MONETIZATION_GOAL_HOURS, subs: MONETIZATION_GOAL_SUBS };

    return buildChannelPageModel({ channels, reconnectKeys, goals, snapshot, stats: stats.videos, insights, episodes, diagnoses, nowMs: Date.now() });
  } catch (error) {
    console.error("trang Kênh: không đọc được danh sách video", error);

    return null;
  }
}
