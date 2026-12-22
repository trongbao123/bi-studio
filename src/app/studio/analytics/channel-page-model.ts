import type { VideoMeta } from "@/db/schema";
import { channelHealth } from "@/lib/channel-health";
import { companionUploads } from "@/lib/companion-schedule";
import type { MonetizationSnapshot } from "@/lib/monetization-snapshot";
import type { VideoInsightsSnapshot } from "@/lib/video-insights-snapshot";
import { youtubeIdFromUrl } from "@/lib/youtube-sync";
import { diagnosisKey, type PublicationDiagnosis } from "./analyst-report";
import { buildChannelCard, buildVideoGroups, type ChannelCardModel, type ChannelRef, type PublicationInput, type VideoGroup } from "./channel-page-view";
import { LONG_FORMAT_LABEL, REEL_CHANNEL, SHORT_FORMAT_PREFIX, YOUTUBE_CONNECT_PATH } from "./constants/channel-page.constant";
import { dedupePublicationsByVideoId } from "./dedupe";
import { toInsightSentence } from "./insight-sentence";

/** Kênh đang chạy kèm id kênh YouTube; `youtubeId` null = chưa nối kênh. */
export interface ActiveChannel extends ChannelRef {
  /** Id kênh trên YouTube; null khi chưa nối. */
  youtubeId: string | null;
}

/** Một tập đã đăng, như đọc từ DB. */
export interface EpisodeRow {
  /** Id video của tập trong studio. */
  id: number;
  /** Tên chương. */
  title: string;
  /** Khoá kênh. */
  channel: string;
  /** Id video dài trên YouTube. */
  long: string | null;
  /** Link YouTube nhập tay khi không có id video dài. */
  url: string | null;
  /** Id Short đời cũ của tập. */
  short: string | null;
  /** Bằng chứng đăng của bản export hiện tại, gồm Short đi kèm. */
  meta: VideoMeta | null;
  /** Thời lượng video dài (giây). */
  durationSec: number | null;
  /** Giờ đăng; null khi chưa hẹn. */
  publishAt: Date | null;
}

/** Hai mốc kiếm tiền. */
export interface MonetizationGoals {
  /** Mốc giờ xem. */
  hours: number;
  /** Mốc đăng ký. */
  subs: number;
}

/** Mọi nguồn đã đọc xong, đầu vào của `buildChannelPageModel`. */
export interface ChannelPageSources {
  /** Các kênh đang chạy, theo thứ tự hiện. */
  channels: ActiveChannel[];
  /** Khoá các kênh đang bị đánh dấu cần cấp lại quyền. */
  reconnectKeys: readonly string[];
  /** Hai mốc kiếm tiền. */
  goals: MonetizationGoals;
  /** Số liệu kiếm tiền đã đồng bộ. */
  snapshot: MonetizationSnapshot;
  /** Lượt xem từng video đã đồng bộ, theo id YouTube. */
  stats: Readonly<Record<string, { views: number }>>;
  /** Số đo giữ chân đã đồng bộ. */
  insights: VideoInsightsSnapshot;
  /** Các tập đã đăng gần nhất của các kênh. */
  episodes: EpisodeRow[];
  /** Nhận định theo `diagnosisKey`. */
  diagnoses: ReadonlyMap<string, PublicationDiagnosis>;
  /** Bây giờ (epoch ms). */
  nowMs: number;
}

/** Bản đăng đủ thông tin để mở trang chi tiết `?video=`. */
export interface DetailPublication {
  /** Id video trên YouTube. */
  id: string;
  /** Khoá kênh. */
  channel: string;
  /** Tên chương. */
  title: string;
  /** Nhãn định dạng: Video dài hoặc Short N. */
  format: string;
  /** Thời lượng (giây); null với Short. */
  duration: number | null;
}

/** Một Reel Facebook của kênh lịch sử. */
export interface ReelRef {
  /** Id Reel. */
  id: string;
  /** Tên clip. */
  title: string;
  /** Id video của tập trong studio. */
  episodeId: number;
}

/** Một kênh trong dải Kênh đã kết nối. */
export interface ChannelConnection {
  /** Khoá kênh. */
  key: string;
  /** Tên hiển thị. */
  name: string;
  /** Id kênh trên YouTube; null khi chưa nối. */
  youtubeId: string | null;
  /** Kênh cần kết nối hoặc cấp lại quyền. */
  needsConnection: boolean;
  /** Đường dẫn kết nối. */
  connectHref: string;
}

/** Toàn bộ dữ liệu đã tính của trang Kênh. */
export interface ChannelPageModel {
  /** Thẻ từng kênh đang chạy. */
  cards: ChannelCardModel[];
  /** Nhóm video theo kênh. */
  groups: VideoGroup[];
  /** Bản đăng cho trang chi tiết. */
  publications: DetailPublication[];
  /** Reel Facebook của kênh lịch sử. */
  reels: ReelRef[];
  /** Dải kênh đã kết nối. */
  connections: ChannelConnection[];
}

/** Một bản đăng trước khi tách phần hiển thị và phần chi tiết. */
interface EpisodePublication extends DetailPublication {
  /** Id video của tập trong studio. */
  episodeId: number;
  /** Là Short. */
  isShort: boolean;
  /** Giờ đăng dạng ISO; null khi chưa hẹn. */
  publishAt: string | null;
}

/**
 * Các bản đăng của một tập: video dài (id từ DB hoặc từ link nhập tay) và Short đi kèm.
 * @param episode - tập đã đăng
 * @returns các bản đăng có id
 */
function publicationsOfEpisode(episode: EpisodeRow): EpisodePublication[] {
  const longId = episode.long ?? youtubeIdFromUrl(episode.url);
  const publishAt = episode.publishAt?.toISOString() ?? null;
  const base = { episodeId: episode.id, channel: episode.channel, title: episode.title, publishAt };
  const longPublication = longId ? [{ ...base, id: longId, format: LONG_FORMAT_LABEL, duration: episode.durationSec, isShort: false }] : [];
  const clips = companionUploads(episode.meta, episode.short);
  const shortPublications = clips.map((clip) => ({ ...base, id: clip.id, format: `${SHORT_FORMAT_PREFIX} ${clip.index + 1}`, duration: null, isShort: true }));

  return [...longPublication, ...shortPublications];
}

/**
 * Các bản đăng của mọi tập, khử trùng theo id YouTube (giữ dòng của tập mới nhất).
 * @param episodes - tập đã đăng
 * @returns bản đăng không trùng id
 */
export function listPublications(episodes: EpisodeRow[]): EpisodePublication[] {
  const all = episodes.flatMap(publicationsOfEpisode);

  return dedupePublicationsByVideoId(all);
}

/**
 * Kênh đang mất kết nối: cờ cần cấp lại quyền (đọc lúc mở trang, xoá ngay khi kết nối lại) hoặc chưa nối kênh YouTube.
 * @param channel - kênh đang chạy
 * @param reconnectKeys - khoá kênh bị đánh dấu cần cấp lại quyền
 * @returns true khi cần kết nối
 */
function isChannelDisconnected(channel: ActiveChannel, reconnectKeys: readonly string[]): boolean {
  return reconnectKeys.includes(channel.key) || !channel.youtubeId;
}

/**
 * Giữ chân phút 2 trung bình của từng kênh.
 * @param sources - nguồn đã đọc
 * @returns trung bình theo khoá kênh; null khi chưa có số
 */
function averageMin2ByChannel(sources: ChannelPageSources): Record<string, number | null> {
  const keys = sources.channels.map((channel) => channel.key);
  const healths = channelHealth(sources.insights, keys, sources.nowMs);
  const entries = healths.map((health) => [health.channel, health.min2] as const);

  return Object.fromEntries(entries);
}

/**
 * Các Reel Facebook đã có id của một tập.
 * @param episode - tập đã đăng
 * @returns Reel của tập
 */
function listReelsOfEpisode(episode: EpisodeRow): ReelRef[] {
  const clips = episode.meta?.companionShort?.clips ?? [];
  const reelClips = clips.filter((clip) => clip.facebookReel?.id);

  return reelClips.map((clip) => ({ id: clip.facebookReel?.id ?? "", title: clip.title, episodeId: episode.id }));
}

/**
 * Các Reel Facebook của kênh lịch sử, trong các tập đang thống kê.
 * @param episodes - tập đã đăng
 * @returns Reel có id
 */
function listReels(episodes: EpisodeRow[]): ReelRef[] {
  const reelEpisodes = episodes.filter((episode) => episode.channel === REEL_CHANNEL);

  return reelEpisodes.flatMap(listReelsOfEpisode);
}

/**
 * Dựng bản đăng thành dòng đầu vào của bảng, gắn lượt xem, giữ chân và nhận định đúng id.
 * @param publications - bản đăng không trùng
 * @param sources - nguồn đã đọc
 * @returns đầu vào bảng video
 */
function toVideoInputs(publications: EpisodePublication[], sources: ChannelPageSources): PublicationInput[] {
  const { stats, insights, diagnoses } = sources;

  return publications.map((publication) => ({
    id: publication.id, episodeId: publication.episodeId, title: publication.title, channel: publication.channel, isShort: publication.isShort,
    publishAt: publication.publishAt, views: stats[publication.id]?.views ?? null, ctr: insights[publication.id]?.ctr ?? null, min2: insights[publication.id]?.min2 ?? null,
    insight: toInsightSentence(diagnoses.get(diagnosisKey(publication.channel, publication.id))?.insight ?? null),
  }));
}

/**
 * Dựng thẻ của một kênh từ mục snapshot kiếm tiền của nó và số bản đăng.
 * @param channel - kênh đang chạy
 * @param sources - nguồn đã đọc
 * @param videoCount - số bản đăng của kênh
 * @returns thẻ kênh
 */
function buildCardOfChannel(channel: ActiveChannel, sources: ChannelPageSources, videoCount: number): ChannelCardModel {
  const { snapshot, reconnectKeys, goals } = sources;
  const entry = snapshot.channels[channel.key];
  const hours = entry?.progress?.hours ?? null;
  const goalHours = entry?.progress?.goalHours ?? goals.hours;
  const subs = entry?.subscribers ?? null;
  const isErrorStale = Boolean(entry?.reconnect);
  const snapshotError = isErrorStale ? null : (entry?.error ?? null);
  const daily = entry?.daily;
  const isDisconnected = isChannelDisconnected(channel, reconnectKeys);

  return buildChannelCard({
    key: channel.key, name: channel.name, isDisconnected, hours, goalHours, subs, goalSubs: goals.subs, snapshotError, videoCount, daily,
  });
}

/**
 * Số bản đăng của một kênh.
 * @param publications - bản đăng không trùng
 * @param channel - khoá kênh
 * @returns số bản đăng
 */
function countPublicationsOfChannel(publications: EpisodePublication[], channel: string): number {
  const ofChannel = publications.filter((publication) => publication.channel === channel);

  return ofChannel.length;
}

/**
 * Dựng thẻ của từng kênh đang chạy.
 * @param sources - nguồn đã đọc
 * @param publications - bản đăng không trùng
 * @returns thẻ theo thứ tự kênh
 */
function buildCards(sources: ChannelPageSources, publications: EpisodePublication[]): ChannelCardModel[] {
  const cards = sources.channels.map((channel) => buildCardOfChannel(channel, sources, countPublicationsOfChannel(publications, channel.key)));

  return cards;
}

/**
 * Dải kênh đã kết nối.
 * @param sources - nguồn đã đọc
 * @returns một mục cho mỗi kênh đang chạy
 */
function buildConnections(sources: ChannelPageSources): ChannelConnection[] {
  const { reconnectKeys } = sources;

  return sources.channels.map((channel) => ({
    key: channel.key, name: channel.name, youtubeId: channel.youtubeId,
    needsConnection: isChannelDisconnected(channel, reconnectKeys),
    connectHref: `${YOUTUBE_CONNECT_PATH}?channel=${encodeURIComponent(channel.key)}`,
  }));
}

/**
 * Dựng toàn bộ dữ liệu trang Kênh từ các nguồn đã đọc; thuần, không I/O.
 * @param sources - nguồn đã đọc
 * @returns thẻ kênh, nhóm video, bản đăng cho trang chi tiết, Reel và dải kênh đã kết nối
 */
export function buildChannelPageModel(sources: ChannelPageSources): ChannelPageModel {
  const publications = listPublications(sources.episodes);
  const groups = buildVideoGroups({
    channels: sources.channels, publications: toVideoInputs(publications, sources), channelMin2: averageMin2ByChannel(sources), nowMs: sources.nowMs,
  });
  const detailPublications = publications.map(({ id, channel, title, format, duration }) => ({ id, channel, title, format, duration }));

  return { cards: buildCards(sources, publications), groups, publications: detailPublications, reels: listReels(sources.episodes), connections: buildConnections(sources) };
}
