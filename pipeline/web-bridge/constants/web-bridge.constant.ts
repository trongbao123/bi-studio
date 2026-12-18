import { WebAiSite } from "../enums/WebAiSite.enum";

/** Thư mục gốc chứa profile Chrome riêng của cầu nối, nằm trong LOCALAPPDATA. */
export const BRIDGE_PROFILE_ROOT = "ma-ton-web-bridge";

/** Toạ độ đặt cửa sổ ra ngoài màn hình để không che máy chủ kênh. */
export const OFFSCREEN_WINDOW_ARG = "--window-position=-32000,-32000";

/** Kích thước cửa sổ đủ lớn để web hiện bố cục máy tính. */
export const WINDOW_SIZE_ARG = "--window-size=1400,1000";

/** Tham số Chrome chung: không giành focus, không hỏi trình duyệt mặc định. */
export const COMMON_CHROME_ARGS = ["--no-first-run", "--no-default-browser-check", "--disable-features=CalculateNativeWinOcclusion"];

/** Cổng HTTP cục bộ Studio gọi để đánh thức cầu nối. */
export const BRIDGE_PORT = 47831;

/** Địa chỉ chỉ nghe trên máy nhà, không mở ra mạng ngoài. */
export const BRIDGE_HOST = "127.0.0.1";

/** Studio được phép đánh thức cầu nối khi chưa đặt WEB_BRIDGE_ORIGINS. */
export const DEFAULT_STUDIO_ORIGINS = [
  "https://bistudio.vercel.app", "https://bi-studio.vercel.app", "https://ma-ton-studio.vercel.app", "http://localhost:3000",
];

/** Trang mở cho từng web AI. */
export const SITE_HOME: Record<WebAiSite, string> = {
  [WebAiSite.Gemini]: "https://aistudio.google.com/prompts/new_chat",
  [WebAiSite.ChatGpt]: "https://chatgpt.com/",
};

/** Đường dẫn nhận lệnh đánh thức. */
export const WAKE_PATH = "/wake";

/** Đường dẫn trả trạng thái cho đèn trên Studio. */
export const STATUS_PATH = "/status";

/** Mã HTTP trả cho preflight CORS. */
export const HTTP_NO_CONTENT = 204;

/** Mã HTTP trả khi đánh thức/hỏi trạng thái thành công. */
export const HTTP_OK = 200;

/** Sự kiện playwright báo cửa sổ trình duyệt đã đóng. */
export const CONTEXT_CLOSE_EVENT = "close";
