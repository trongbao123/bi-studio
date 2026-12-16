import { RIVAL_MIN_DURATION_MINUTES, RIVAL_MONTH_MS, RIVAL_RECENT_MONTHS, RIVAL_SECONDS_PER_MINUTE, RIVAL_SEED_LINE } from "./constants/life-rival.constant";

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
  /** Số ứng viên tối đa giữ lại. */
  limit: number;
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

/** Chỉ giữ video đủ dài, không trùng, không phải của mình; xếp theo view giảm dần và cắt theo giới hạn. */
export function selectRivalShortlist({ candidates, ownChannelIds, limit }: RivalShortlistInput): RivalCandidate[] {
  const minSeconds = RIVAL_MIN_DURATION_MINUTES * RIVAL_SECONDS_PER_MINUTE;
  const seen = new Set<string>();
  const kept: RivalCandidate[] = [];
  for (const candidate of candidates) {
    const isOwn = ownChannelIds.includes(candidate.channelId);
    const isRejected = candidate.durationSeconds < minSeconds || isOwn || seen.has(candidate.id);
    if (isRejected) {
      continue;
    }

    seen.add(candidate.id);
    kept.push(candidate);
  }
  const sorted = kept.sort(byViewsDescending);

  return sorted.slice(0, limit);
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
