import path from "node:path";
import { chromium, type BrowserContext, type LaunchOptions } from "playwright-core";
import { findChrome } from "../three-browser";
import { BRIDGE_PROFILE_ROOT, COMMON_CHROME_ARGS, OFFSCREEN_WINDOW_ARG, SITE_HOME, WINDOW_SIZE_ARG } from "./constants/web-bridge.constant";
import type { WebAiSite } from "./enums/WebAiSite.enum";

/** Cách mở Chrome cho cầu nối. */
export interface BridgeLaunchRequest {
  /** Đường dẫn chrome.exe. */
  executablePath: string;
  /** true = hiện giữa màn hình (đăng nhập lần đầu); false = chạy ngoài màn hình. */
  visible: boolean;
}

/**
 * Thư mục profile cố định của một web AI — giữ đăng nhập qua mỗi lần mở máy.
 * @param site - web AI
 * @param env - biến môi trường (LOCALAPPDATA)
 * @returns đường dẫn profile
 */
export function profileDirOf(site: WebAiSite, env: Record<string, string | undefined> = process.env): string {
  const localAppData = env.LOCALAPPDATA ?? path.join(env.USERPROFILE ?? ".", "AppData", "Local");

  return path.join(localAppData, BRIDGE_PROFILE_ROOT, site);
}

/**
 * Tham số mở Chrome: luôn có cửa sổ thật (web dễ chặn headless), chế độ nền thì đặt ngoài màn hình.
 * @param request - đường dẫn Chrome và chế độ hiện
 * @returns tham số cho playwright
 */
export function bridgeLaunchOptions(request: BridgeLaunchRequest): LaunchOptions {
  const placement = request.visible ? [] : [OFFSCREEN_WINDOW_ARG];
  const args = [...COMMON_CHROME_ARGS, WINDOW_SIZE_ARG, ...placement];

  return { executablePath: request.executablePath, headless: false, args };
}

/**
 * Mở profile cố định của một web AI và vào trang chính của nó.
 * @param site - web AI
 * @param visible - hiện cửa sổ ra màn hình hay không
 * @returns phiên trình duyệt đã mở trang
 */
export async function openSite(site: WebAiSite, visible: boolean): Promise<BrowserContext> {
  const options = bridgeLaunchOptions({ executablePath: findChrome(), visible });
  const context = await chromium.launchPersistentContext(profileDirOf(site), { ...options, viewport: null });
  const [existing] = context.pages();
  const page = existing ?? await context.newPage();
  await page.goto(SITE_HOME[site]);

  return context;
}
