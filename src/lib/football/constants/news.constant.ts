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
  { id: "espn", outlet: "ESPN", lang: NewsLang.EN, url: "https://www.espn.com/espn/rss/soccer/news", footballOnly: true, batchStamped: true },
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
/** Trần riêng của một feed RSS (đo 23/12/2026: feed lớn nhất 202 KB). */
export const NEWS_FEED_MAX_BYTES = 1_000_000;
/** Trần riêng của một trang bài (đo 23/12/2026: trang lớn nhất 556 KB). */
export const NEWS_PAGE_MAX_BYTES = 3_000_000;
/** Độ dài tối đa của thân mỗi bài đưa vào hồ sơ, cắt ở cuối câu. */
export const ARTICLE_MAX_CHARS = 1500;
/** Tỉ số trong chừng này ký tự đầu là dấu hiệu bài tường thuật trận. */
export const MATCH_LEAD_CHARS = 600;
/** Trần số báo được cộng điểm cho một nhân vật chính. */
export const MAX_REACH = 4;
/** Số trang bài tải cùng lúc trên một tên miền. */
export const PAGE_CONCURRENCY_PER_HOST = 2;
/** Tổng thời gian cho một đợt tải trang bài; quá hạn thì bài còn lại dùng tóm tắt. */
export const PAGE_BUDGET_MS = 60_000;
/** Chờ trước khi thử lại khi bị 429 mà máy chủ không nêu thời gian. */
export const RETRY_DELAY_MS = 2000;
/** Chờ tối đa dù máy chủ đòi lâu hơn. */
export const RETRY_DELAY_MAX_MS = 5000;
/** Tải thân bài dư ra ngần này tin, để tin lên thay sau khi áp trần vẫn có thân. */
export const SPARE_STORIES = 10;
/** Khi không rõ ngày đấu, tin vượt số này của một cặp đội bị xếp xuống cuối. */
export const MAX_STORIES_PER_MATCH = 2;
/** Ngày đấu nêu trong bài chỉ tính khi cách lúc đăng không quá ngần này ngày. */
export const MATCH_DAY_LOOKBACK_DAYS = 4;
/** Số bài (khác báo) được tải thân cho mỗi tin. */
export const ARTICLES_PER_STORY = 2;
/** Ít hơn ngần này từ hữu ích thì bỏ khung; bằng khoảng bốn tin có đủ thân bài sau khi cắt. */
export const MIN_USEFUL_WORDS = 1000;
/** Số tin Việt Nam tối thiểu trong hồ sơ khi có đủ. */
export const MIN_LOCAL_STORIES = 5;
/** Trận FPL xác nhận muộn còn được đưa vào bản sau trong ngần này giờ. */
export const RESULT_LOOKBACK_HOURS = 26;
/** Đồng hồ nguồn được phép lệch tới ngần này trước khi coi là ngày tương lai. */
export const FUTURE_TOLERANCE_MS = 5 * 60_000;
/** Độ dài tối đa của phần tóm tắt giữ lại, tránh chép nguyên bài. */
export const SUMMARY_MAX_CHARS = 400;

/** Số tin tối đa đưa vào hồ sơ. */
export const MAX_STORIES = 40;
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
