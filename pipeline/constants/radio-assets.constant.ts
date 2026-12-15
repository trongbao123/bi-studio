import { RadioScene } from "../enums/RadioScene.enum";

/** Mỗi cửa sổ bối cảnh hướng tới ba phút lời kể, các cửa sổ chia đều phần dư. */
export const RADIO_SEGMENT_SECONDS = 180;

/** Không kéo dài một bối cảnh quá bốn phút khi số đoạn được làm tròn xuống. */
export const MAX_RADIO_SEGMENT_SECONDS = 240;

/** Radio chỉ vẽ một người kể. Ảnh minh hoạ cao trào được tắt. */
export const RADIO_PORTRAIT_COUNT = 1;

/** Bối cảnh mặc định khi cửa sổ lời kể không có địa điểm. */
export const DEFAULT_SCENERY = { scene: RadioScene.Village, words: /(?<![\p{L}\p{N}])(?:làng quê|thôn làng|làng cũ|đầu làng|trong làng|về làng|cổng làng|^làng[.!?]?$)(?![\p{L}\p{N}])/giu, query: "village countryside" };

/** Tín hiệu bối cảnh khớp trọn từ tiếng Việt. Thứ tự chỉ phân giải số lần bằng nhau. */
export const RADIO_SCENERY = [
  { scene: RadioScene.Hospital, words: /(?<![\p{L}\p{N}])(?:bệnh viện|phòng bệnh|phòng cấp cứu|phòng khám)(?![\p{L}\p{N}])/giu, query: "hospital corridor" },
  { scene: RadioScene.Rice, words: /(?<![\p{L}\p{N}])(?:đồng lúa|ruộng lúa|ra ruộng|ngoài ruộng|gặt lúa|^ruộng[.!?]?$)(?![\p{L}\p{N}])/giu, query: "rice field" },
  { scene: RadioScene.Night, words: /(?<![\p{L}\p{N}])(?:phố đêm|thành phố|đèn đường)(?![\p{L}\p{N}])/giu, query: "night street" },
  { scene: RadioScene.Rain, words: /(?<![\p{L}\p{N}])(?:cơn mưa|trời mưa|đổ mưa|mưa rơi|mưa phùn|mưa rào|mưa tầm tã|^mưa[.!?]?$)(?![\p{L}\p{N}])/giu, query: "rain street" },
  { scene: RadioScene.Market, words: /(?<![\p{L}\p{N}])(?:đi chợ|đầu chợ|cổng chợ|ở chợ|vào chợ|ra chợ|khu chợ|chợ quê|sạp hàng|^chợ[.!?]?$)(?![\p{L}\p{N}])/giu, query: "street market" },
  { scene: RadioScene.River, words: /(?<![\p{L}\p{N}])(?:dòng sông|bến đò|bờ sông|qua sông|ven sông|trên sông|sông nước|^sông[.!?]?$)(?![\p{L}\p{N}])/giu, query: "river landscape" },
  { scene: RadioScene.House, words: /(?<![\p{L}\p{N}])(?:nhà cũ|nhà ba gian|mái hiên|sân nhà|ngoài sân|giữa sân|trước sân|trong sân|sân gạch)(?![\p{L}\p{N}])/giu, query: "old house" },
  { scene: RadioScene.Kitchen, words: /(?<![\p{L}\p{N}])(?:nhà bếp|gian bếp|vào bếp|xuống bếp|trong bếp|nấu ăn|^bếp[.!?]?$)(?![\p{L}\p{N}])/giu, query: "kitchen" },
  { scene: RadioScene.Temple, words: /(?<![\p{L}\p{N}])(?:nghĩa trang|đi chùa|ngôi chùa|cổng chùa|sân chùa|trong chùa|ở chùa|vào chùa|viếng mộ|^chùa[.!?]?$)(?![\p{L}\p{N}])/giu, query: "temple" },
  DEFAULT_SCENERY,
];

/** Endpoint hiện hành của Pixabay Videos API. */
export const PIXABAY_SEARCH = "https://pixabay.com/api/videos/";

/** Giới hạn thời gian và dung lượng của một yêu cầu stock. */
export const STOCK_LIMITS = {
  cacheBytes: 5 * 1024 ** 3,
  redirects: 3, searchMs: 12_000, downloadMs: 90_000, maxBytes: 128 * 1024 * 1024,
  cacheMs: 24 * 60 * 60 * 1000, width: 1920, height: 1080, preferredSeconds: 15, searchCount: "15",
} as const;

/** Thư mục dùng chung clips và biên nhận theo truy vấn, nằm cạnh cache từng video. */
export const STOCK_CACHE_FOLDER = "radio-stock-pixabay";

/** Dấu hiệu video tập trung vào khuôn mặt, hoặc chuyển động quá nhanh. */
export const UNSUITABLE_VIDEO = /close[ -]?up|looking[ -]at[ -](?:the[ -])?camera|portrait|time[ -]?lapse|hyper[ -]?lapse|fast[ -]motion/i;

/** Kích thước ảnh logic trước khi đặt vào khung hình. */
export const RADIO_PICTURE = {
  portrait: { width: 768, height: 1024, seed: 1 },
  scenery: { width: 1280, height: 768, seed: 2 },
  matte: "format=yuva444p,chromakey=0x00ff00:0.19:0.065,format=rgba,despill=type=green",
  lookLimit: 500,
} as const;

/** Nền phòng thu trung tính khi nhà cung cấp ảnh cũng hết lượt sau khi đã vẽ người kể. */
export const STUDIO_BACKDROP = "gradients=s=1280x768:c0=0x80715d:c1=0x273c45:x0=180:y0=230:x1=1130:y1=620:t=radial:seed=1";

/** CDN stock chính thức. Link cũ dùng host khác được bỏ qua để chọn bản Pixabay kế tiếp. */
export const PIXABAY_MEDIA_HOSTS: readonly string[] = ["cdn.pixabay.com", "pixabay.com"];

/** Theo redirect thủ công để kiểm origin trước từng lần kết nối tải video. */
export const PIXABAY_REDIRECTS: readonly number[] = [301, 302, 303, 307, 308];

/** Giữ header xác thực trên đúng endpoint tìm kiếm. */
export const PIXABAY_SEARCH_REDIRECT = "error";

/** Cache JSON của Pixabay và thời gian chờ quota theo API. */
export const PIXABAY_CACHE = { encoding: "utf8", cooldown: "quota-reset.txt", resetSeconds: 60, rateLimited: 429, millisecondsPerSecond: 1000 } as const;

/** Thuật toán lấy dấu định danh cache và hạt giống xoay nền. */
export const RADIO_HASH_ALGORITHM = "sha256";
