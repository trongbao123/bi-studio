import { isWorkbenchPath } from "@/lib/studio/full-bleed-route";

/** Số mili giây một giây. */
const MS_PER_SECOND = 1000;

/** Số khung hình tối đa mỗi giây. */
const MAX_FPS = 30;

/** Dung sai khi so độ phân giải với mức sàn. */
const RESOLUTION_EPSILON = 0.01;

/** Khoảng cách tối thiểu giữa hai khung vẽ để không quá 30fps, mili giây. */
export const AMBIENT_FRAME_MS = MS_PER_SECOND / MAX_FPS;

/** Độ phân giải ban đầu của nền so với cửa sổ. */
export const AMBIENT_RESOLUTION_START = 0.5;

/** Độ phân giải thấp nhất của nền. */
export const AMBIENT_RESOLUTION_MIN = 0.22;

/** Hệ số giảm độ phân giải mỗi lần máy không theo kịp. */
const RESOLUTION_STEP = 0.65;

/** Dưới mức fps này thì hạ chất lượng. */
const FPS_DEGRADE_BELOW = 20;

/** Dưới mức fps này ở độ phân giải thấp nhất thì đóng băng. */
const FPS_FREEZE_BELOW = 12;

/** Số khung giữa hai lần đo fps. */
export const AMBIENT_MEASURE_FRAMES = 45;

/** Các đường dẫn không dựng nền: đăng nhập và trang công khai có nền riêng. */
const AMBIENT_OFF_PREFIXES: readonly string[] = ["/login", "/about", "/privacy"];

/** Khoá localStorage lưu việc chủ kênh tắt nền. */
export const AMBIENT_OFF_KEY = "ambient.off";

/** Kết quả đánh giá chất lượng. */
export interface AmbientQuality {
  /** Độ phân giải mới so với cửa sổ. */
  resolution: number;
  /** Máy quá yếu: vẽ một khung tĩnh rồi dừng. */
  isFrozen: boolean;
}

/** Đầu vào đánh giá chất lượng. */
export interface AmbientQualityInput {
  /** Độ phân giải hiện tại. */
  resolution: number;
  /** fps vừa đo. */
  fps: number;
}

/** Đầu vào quyết định có dựng nền không. */
export interface AmbientEnabledInput {
  /** Đường dẫn hiện tại. */
  pathname: string;
  /** Chủ kênh đã tắt nền. */
  isOff: boolean;
}

/**
 * Đã đủ thời gian để vẽ khung kế tiếp chưa.
 * @param now - mốc hiện tại, ms
 * @param lastFrameAt - mốc khung vẽ trước, ms
 * @returns true khi nên vẽ
 */
export function shouldRenderFrame(now: number, lastFrameAt: number): boolean {
  return now - lastFrameAt >= AMBIENT_FRAME_MS - 1;
}

/**
 * fps đo được trong một cửa sổ.
 * @param frames - số khung đã vẽ
 * @param elapsedMs - thời gian trôi, ms
 * @returns fps; vô hạn khi thời gian bằng 0
 */
export function fpsOf(frames: number, elapsedMs: number): number {
  if (elapsedMs <= 0) {
    return Number.POSITIVE_INFINITY;
  }

  return (frames * MS_PER_SECOND) / elapsedMs;
}

/**
 * Bước hạ chất lượng khi máy không theo kịp: giảm độ phân giải, cuối cùng đóng băng.
 * @param quality - độ phân giải hiện tại và fps vừa đo
 * @returns độ phân giải mới và cờ đóng băng
 */
export function nextQuality(quality: AmbientQualityInput): AmbientQuality {
  const { resolution, fps } = quality;
  if (fps >= FPS_DEGRADE_BELOW) {
    return { resolution, isFrozen: false };
  }

  const isAtFloor = resolution <= AMBIENT_RESOLUTION_MIN + RESOLUTION_EPSILON;
  if (isAtFloor) {
    return { resolution: AMBIENT_RESOLUTION_MIN, isFrozen: fps < FPS_FREEZE_BELOW };
  }

  const lowered = Math.max(AMBIENT_RESOLUTION_MIN, resolution * RESOLUTION_STEP);

  return { resolution: lowered, isFrozen: false };
}

/**
 * Có dựng nền không: không ở trang đăng nhập/công khai, không ở xưởng phim nền đục, và chủ kênh chưa tắt.
 * @param state - đường dẫn và cờ tắt
 * @returns true khi dựng nền
 */
export function isAmbientEnabled(state: AmbientEnabledInput): boolean {
  if (state.isOff || isWorkbenchPath(state.pathname)) {
    return false;
  }

  return !AMBIENT_OFF_PREFIXES.some((prefix) => state.pathname === prefix || state.pathname.startsWith(`${prefix}/`));
}
