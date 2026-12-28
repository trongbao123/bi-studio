/**
 * Hồ sơ nội dung theo kênh: mỗi kênh một ngách (kênh gốc = tiên hiệp, "chuyen-doi" = chuyện đời / tâm lý).
 * Những chỗ chữ cố định kiểu tiên hiệp (hashtag, tên playlist, câu kêu gọi) đọc từ đây thay vì viết cứng.
 */
import { DETECTIVE_CHANNEL_KEY } from "@/lib/detective/detective-story";
import { FOOTBALL_CHANNEL_KEY } from "@/lib/football/football-story";

export type ChannelProfile = {
  /** Thể loại tổng quát cho tên playlist: "Truyện Audio Tu Tiên". */
  playlistLabel: string;
  /** Hashtag cố định đầu mô tả. */
  hashtags: string[];
  /** Hashtag cho Short. */
  shortHashtags: string[];
  /** Mỗi video dài cách nhau ít nhất ngần này ngày (1 = mỗi ngày). */
  publishEveryDays: number;
  /** Nhịp dày hơn khi còn lứa video tồn được xếp hạng (`meta.renderRank`) chưa lên YouTube; hết lứa thì về `publishEveryDays`. */
  backlogEveryDays?: number;
  /** Giờ đăng video (UTC): 8 = 15h giờ Việt Nam. Đổi giờ của kênh nào thì sửa ở hồ sơ kênh đó; video đã xếp lịch không bị dời. */
  publishHourUtc: number;
  /** Nhịp đăng nói trong bình luận kêu gọi đăng ký. */
  cadence: string;
  /** Tên kênh trên YouTube — có thì lúc kết nối phải khớp (cùng account Google dễ chọn nhầm kênh cá nhân). */
  youtubeTitle?: string;
};

const MAIN: ChannelProfile = {
  playlistLabel: "Truyện Audio Tu Tiên",
  hashtags: ["#TruyenAudio", "#TruyenTuTien", "#TienHiep"],
  shortHashtags: ["#shorts", "#truyentutien", "#truyenaudio"],
  publishEveryDays: 1,
  publishHourUtc: 8,
  cadence: "tập mới mỗi ngày",
};

const PROFILES: Record<string, ChannelProfile> = {
  main: MAIN,
  "chuyen-doi": {
    playlistLabel: "Chuyện Đời Audio",
    hashtags: ["#ChuyenDoi", "#CauChuyenCuocSong", "#TruyenAudio"],
    shortHashtags: ["#shorts", "#chuyendoi", "#cauchuyencuocsong"],
    // Chủ kênh 7/12/2026: lứa 24 video tồn (có renderRank) đăng mỗi ngày, hết lứa thì 2 ngày một video.
    publishEveryDays: 2,
    backlogEveryDays: 1,
    // 1/12/2026: video tốt nhất đăng 21h30, các kênh cùng ngách đăng 18–19h30 → 19h giờ Việt Nam (12h UTC) thay vì 15h.
    publishHourUtc: 12,
    cadence: "chuyện mới 2 ngày một lần",
    youtubeTitle: "Chuyện Đời Lắng Đọng",
  },
  // Kênh 3 (21/11/2026): lịch sử VN + thế giới, tài liệu không hư cấu, ~45 phút, 3 ngày một video.
  "lich-su": {
    playlistLabel: "Lịch Sử Kể Chuyện",
    hashtags: ["#LichSu", "#SuKyKeChuyen", "#LichSuTheGioi"],
    shortHashtags: ["#shorts", "#lichsu", "#sukykechuyen"],
    publishEveryDays: 3,
    publishHourUtc: 12,
    cadence: "video mới mỗi 3 ngày",
    youtubeTitle: "Sử Ký Kể Chuyện",
  },
  [FOOTBALL_CHANNEL_KEY]: {
    playlistLabel: "Bóng Đá Cà Khịa",
    hashtags: ["#BongDa", "#BongDaCaKhia", "#TinBongDa"],
    shortHashtags: ["#shorts", "#bongda", "#bongdacakhia"],
    publishEveryDays: 1,
    publishHourUtc: 13,
    cadence: "bản tin sáng và tối mỗi ngày",
    youtubeTitle: "Bóng Đá Cà Khịa",
  },
  [DETECTIVE_CHANNEL_KEY]: {
    playlistLabel: "Truyện Trinh Thám Audio",
    hashtags: ["#TruyenTrinhTham", "#TrinhTham", "#PhaAn"],
    shortHashtags: ["#shorts", "#trinhtham", "#phaan"],
    publishEveryDays: 1,
    publishHourUtc: 14,
    cadence: "vụ án mới mỗi đêm",
    youtubeTitle: "Trinh Thám Nửa Đêm",
  },
};

const norm = (s: string) => s.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/** Kênh vừa chọn ở màn Google có đúng kênh mong đợi không (hồ sơ không đặt tên thì luôn đúng). */
export function titleMatches(ch: string, title: string | null) {
  const want = channelProfile(ch).youtubeTitle;
  return !want || (title != null && norm(title) === norm(want));
}

export const channelProfile = (ch: string | null | undefined): ChannelProfile => PROFILES[ch ?? "main"] ?? MAIN;

/** Chênh lệch giờ Việt Nam so với UTC. */
const VN_OFFSET_HOURS = 7;

/** Giờ đăng của kênh theo giờ Việt Nam, dạng "19h" — dùng trong lời kêu gọi / video kết. */
export const publishHourLabel = (ch: string | null | undefined) => `${channelProfile(ch).publishHourUtc + VN_OFFSET_HOURS}h`;

/** Số ngày giãn cách giữa hai video dài: còn video tồn được xếp hạng chưa đăng → nhịp tồn kho, hết → nhịp thường. */
export function publishSpacingDays(profile: Pick<ChannelProfile, "publishEveryDays" | "backlogEveryDays">, rankedBacklog: number): number {
  return rankedBacklog > 0 && profile.backlogEveryDays ? profile.backlogEveryDays : profile.publishEveryDays;
}
