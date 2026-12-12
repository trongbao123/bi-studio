export type PushSupport = "ready" | "ios-install" | "unsupported";

export type PushEnvironment = {
  userAgent: string;
  maxTouchPoints: number;
  /** Đang chạy từ icon màn hình chính (display-mode standalone / navigator.standalone). */
  standalone: boolean;
  /** Có đủ serviceWorker + PushManager + Notification. */
  hasPushApi: boolean;
};

function isIos({ userAgent, maxTouchPoints }: PushEnvironment): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  // iPadOS giả UA máy tính: chỉ lộ qua màn hình cảm ứng.
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

/** iOS chỉ cho Web Push khi app đã thêm vào màn hình chính (16.4+) → ngoài đó phải hướng dẫn cài trước. */
export function detectPushSupport(env: PushEnvironment): PushSupport {
  if (isIos(env) && !env.standalone) return "ios-install";
  return env.hasPushApi ? "ready" : "unsupported";
}

const BASE64_BLOCK_LENGTH = 4;

/** Khoá VAPID công khai (base64url) → byte cho `pushManager.subscribe({ applicationServerKey })`. */
export function urlBase64ToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url + "=".repeat((BASE64_BLOCK_LENGTH - (base64Url.length % BASE64_BLOCK_LENGTH)) % BASE64_BLOCK_LENGTH);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
