import { RIVAL_CHANNEL_POPULAR_QUERY, RIVAL_MIN_DURATION_MINUTES, RIVAL_MONTH_MS, RIVAL_NICHE_EXCLUDE_TERMS, RIVAL_NICHE_INCLUDE_TERMS, RIVAL_RECENT_MONTHS, RIVAL_SECONDS_PER_MINUTE, RIVAL_SEED_LINE, RIVAL_SEED_VIDEO_LINE } from "./constants/life-rival.constant";

/** Video ứng viên đọc từ kết quả tìm kiếm hoặc trang kênh. */
export interface RivalCandidate {
  /** ID video. */
  id: string;
  /** ID kênh đăng video. */
  channelId: string;
  /** Lượt xem hiện tại. */
  views: number;
  /** Thời lượng (giây). */
  durationSeconds: number;
  /** Tiêu đề (và mô tả nếu có); thiếu thì không lọc ngách. */
  title?: string;
}

/** Kênh đối thủ lưu trong DB. */
export interface RivalChannel {
  /** ID kênh YouTube (UC…). */
  channelId: string;
  /** Tên hiển thị. */
  name: string;
}

/** Bộ lọc danh sách xem trước. */
export interface RivalShortlistInput {
  /** Ứng viên thô, có thể trùng. */
  candidates: readonly RivalCandidate[];
  /** Kênh của mình, loại khỏi danh sách. */
  ownChannelIds: readonly string[];
  /** Số ứng viên tối đa giữ lại (không tính video seed). */
  limit: number;
  /** Video khai báo ở file seed: luôn được xét, bỏ qua lọc độ dài và ngách, đứng đầu danh sách. */
  pinned?: readonly RivalCandidate[];
  /** Kênh đối thủ đã biết: video của các kênh này đứng trước video từ tìm kiếm. */
  rivalChannelIds?: readonly string[];
}

/** Video đã tải đủ metadata, dùng để xếp hạng. */
export interface RivalRankable {
  /** ID video. */
  id: string;
  /** Lượt xem. */
  views: number;
  /** Ngày đăng dạng YYYY-MM-DD. */
  uploadedOn: string;
}

/** Tham số xếp hạng theo độ mới rồi theo view. */
export interface RivalRankInput<Video extends RivalRankable> {
  /** Video đã có ngày đăng. */
  videos: readonly Video[];
  /** Thời điểm tính độ mới. */
  now: Date;
  /** Số video giữ lại. */
  count: number;
}

/** So sánh xếp view giảm dần. */
function byViewsDescending(left: { views: number }, right: { views: number }): number {
  return right.views - left.views;
}

/** Mẫu khớp trọn một từ trong danh sách, không phân biệt hoa thường. */
function wholeWordPattern(terms: readonly string[]): RegExp {
  const escaped = terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));

  const pattern = new RegExp(`(?<![\\p{L}\\p{M}])(?:${escaped.join("|")})(?![\\p{L}\\p{M}])`, "iu");

  return pattern;
}

/** Tiêu đề nhắc tới ngách tuổi già/gia đình. */
const NICHE_INCLUDE = wholeWordPattern(RIVAL_NICHE_INCLUDE_TERMS);

/** Tiêu đề thuộc thể loại lạc ngách. */
const NICHE_EXCLUDE = wholeWordPattern(RIVAL_NICHE_EXCLUDE_TERMS);

/** Video đúng ngách: có từ ngách và không có từ lạc ngách; chưa biết tiêu đề thì không loại. */
export function isRivalNicheTitle(title: string | undefined): boolean {
  if (title === undefined) {
    return true;
  }

  return NICHE_INCLUDE.test(title) && !NICHE_EXCLUDE.test(title);
}

/** Video của kênh đối thủ đứng trước, mỗi nhóm xếp theo view giảm dần. */
function byRivalChannelThenViews(rivalChannelIds: ReadonlySet<string>): (left: RivalCandidate, right: RivalCandidate) => number {
  return (left, right) => {
    const leftRank = Number(rivalChannelIds.has(left.channelId));
    const rightRank = Number(rivalChannelIds.has(right.channelId));

    return rightRank - leftRank || byViewsDescending(left, right);
  };
}

/**
 * Video seed đứng đầu (luôn được xét), rồi video đủ dài, đúng ngách, không trùng, không phải của mình;
 * video kênh đối thủ trước video tìm kiếm, mỗi nhóm theo view giảm dần; phần còn lại cắt theo giới hạn.
 */
export function selectRivalShortlist({ candidates, ownChannelIds, limit, pinned = [], rivalChannelIds = [] }: RivalShortlistInput): RivalCandidate[] {
  const minSeconds = RIVAL_MIN_DURATION_MINUTES * RIVAL_SECONDS_PER_MINUTE;
  const pinnedIds = pinned.map(video => video.id);
  const seen = new Set<string>(pinnedIds);
  const kept: RivalCandidate[] = [];
  for (const candidate of candidates) {
    const isOwn = ownChannelIds.includes(candidate.channelId);
    const isRejected = candidate.durationSeconds < minSeconds || isOwn || seen.has(candidate.id) || !isRivalNicheTitle(candidate.title);
    if (isRejected) {
      continue;
    }

    seen.add(candidate.id);
    kept.push(candidate);
  }
  const rivalChannels = new Set(rivalChannelIds);
  const sorted = kept.sort(byRivalChannelThenViews(rivalChannels));

  return [...pinned, ...sorted.slice(0, limit)];
}

/** Địa chỉ trang video của kênh, xếp theo phổ biến nhất. */
export function rivalChannelListingUrl(channelId: string): string {
  return `https://www.youtube.com/channel/${channelId}/${RIVAL_CHANNEL_POPULAR_QUERY}`;
}

/** Đổi thời lượng "h:mm:ss" hoặc "m:ss" của file seed sang giây. */
function clockToSeconds(clock: string): number {
  const parts = clock.split(":").map(Number);

  return parts.reduce((total, part) => total * RIVAL_SECONDS_PER_MINUTE + part, 0);
}

/** Video khai báo trong file seed `id|kênh|https://www.youtube.com/channel/<id>|view|thời lượng|ngày|tiêu đề`; dòng hỏng bị bỏ, trùng id giữ dòng đầu. */
export function parseRivalSeedVideos(text: string): RivalCandidate[] {
  const videos = new Map<string, RivalCandidate>();
  for (const line of text.split(/\r?\n/)) {
    const match = RIVAL_SEED_VIDEO_LINE.exec(line);
    if (match && !videos.has(match[1])) {
      videos.set(match[1], { id: match[1], channelId: match[2], views: Number(match[3]), durationSeconds: clockToSeconds(match[4]), title: match[5] });
    }
  }

  return [...videos.values()];
}

/** Video đăng trong RIVAL_RECENT_MONTHS tháng gần đây đứng trước, mỗi nhóm xếp theo view giảm dần. */
export function rankRivalVideos<Video extends RivalRankable>({ videos, now, count }: RivalRankInput<Video>): Video[] {
  const cutoff = now.getTime() - RIVAL_RECENT_MONTHS * RIVAL_MONTH_MS;
  const isRecent = (video: Video): boolean => new Date(video.uploadedOn).getTime() >= cutoff;
  const recent = videos.filter(isRecent).sort(byViewsDescending);
  const older = videos.filter(video => !isRecent(video)).sort(byViewsDescending);
  const ranked = [...recent, ...older];

  return ranked.slice(0, count);
}

/** Danh sách kênh duy nhất từ file seed `id|tên kênh|https://www.youtube.com/channel/<id>|…`; dòng hỏng bị bỏ. */
export function parseRivalSeedChannels(text: string): RivalChannel[] {
  const channels = new Map<string, RivalChannel>();
  for (const line of text.split(/\r?\n/)) {
    const match = RIVAL_SEED_LINE.exec(line);
    if (match && !channels.has(match[2])) {
      channels.set(match[2], { channelId: match[2], name: match[1] });
    }
  }

  return [...channels.values()];
}
