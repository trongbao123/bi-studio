import { MS_PER_HOUR } from "../../video-highlights";
import { NewsLang } from "../enums/NewsLang.enum";
import type { NewsFeed } from "../interfaces/news-feed.interface";

/** Bảy feed được dùng. */
export const FOOTBALL_FEEDS: readonly NewsFeed[] = [
  { id: "vnexpress", outlet: "VnExpress", lang: NewsLang.VI, url: "https://vnexpress.net/rss/the-thao.rss", footballOnly: false },
  { id: "tuoitre", outlet: "Tuổi Trẻ", lang: NewsLang.VI, url: "https://tuoitre.vn/rss/the-thao.rss", footballOnly: false },
  { id: "thanhnien", outlet: "Thanh Niên", lang: NewsLang.VI, url: "https://thanhnien.vn/rss/the-thao.rss", footballOnly: false },
  { id: "dantri", outlet: "Dân trí", lang: NewsLang.VI, url: "https://dantri.com.vn/rss/the-thao.rss", footballOnly: false },
  { id: "bbc", outlet: "BBC", lang: NewsLang.EN, url: "https://feeds.bbci.co.uk/sport/football/rss.xml", footballOnly: true },
  { id: "guardian", outlet: "The Guardian", lang: NewsLang.EN, url: "https://www.theguardian.com/football/rss", footballOnly: true },
  { id: "espn", outlet: "ESPN", lang: NewsLang.EN, url: "https://www.espn.com/espn/rss/soccer/news", footballOnly: true },
];

/** Tên miền (và tên miền con) được phép tải hoặc trích link. */
export const ALLOWED_NEWS_DOMAINS: readonly string[] = [
  "vnexpress.net", "tuoitre.vn", "thanhnien.vn", "dantri.com.vn", "bbc.co.uk", "bbc.com", "bbci.co.uk", "theguardian.com", "espn.com", "fantasy.premierleague.com",
];

/** Lịch và tỉ số Ngoại hạng Anh. */
export const FPL_FIXTURES_URL = "https://fantasy.premierleague.com/api/fixtures/";
/** Bảng tên đội của FPL. */
export const FPL_BOOTSTRAP_URL = "https://fantasy.premierleague.com/api/bootstrap-static/";

/** Hạn của mỗi request. */
export const NEWS_TIMEOUT_MS = 20_000;
/** Số lần chuyển hướng tối đa. */
export const NEWS_MAX_REDIRECTS = 3;
/** Dung lượng tối đa của một phản hồi. */
export const NEWS_MAX_BYTES = 8_000_000;
/** Đồng hồ nguồn được phép lệch tới ngần này trước khi coi là ngày tương lai. */
export const FUTURE_TOLERANCE_MS = 5 * 60_000;
/** Độ dài tối đa của phần tóm tắt giữ lại, tránh chép nguyên bài. */
export const SUMMARY_MAX_CHARS = 400;

/** Số tin tối đa đưa vào hồ sơ. */
export const MAX_STORIES = 25;
/** Ít hơn ngần này tin thì bỏ khung. */
export const MIN_STORIES = 4;

/** Cửa sổ tin của bản tin. */
export const NEWS_WINDOW_HOURS = 14;
/** Cửa sổ nối dài tối đa khi khung trước bị bỏ. */
export const NEWS_WINDOW_MAX_HOURS = 26;
/** Cửa sổ của tập hài (4 ngày). */
export const COMEDY_WINDOW_HOURS = 96;
/** Lịch đấu nêu trước bao nhiêu giờ sau mốc khung. */
export const UPCOMING_HOURS = 36;
/** Một trận kéo dài chừng này kể từ giờ bóng lăn. */
export const MATCH_DURATION_MS = 2 * MS_PER_HOUR;
