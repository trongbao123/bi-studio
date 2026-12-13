import type { Object3D } from "three";
import type { Tier } from "./tier";

/** Máy nhẹ (ambient) không đợi lâu: thà dùng rồng thủ tục còn hơn trễ nền. */
const AMBIENT_LOAD_TIMEOUT_MS = 1500;
const DEFAULT_LOAD_TIMEOUT_MS = 5000;

/** Hạn chờ nạp GLB rồng theo tier. */
export function dragonLoadTimeoutMs(tier: Tier): number {
  return tier === "ambient" ? AMBIENT_LOAD_TIMEOUT_MS : DEFAULT_LOAD_TIMEOUT_MS;
}

export type DragonLoadOptions = {
  load: () => Promise<Object3D>;
  timeoutMs: number;
  log: (message: string) => void;
};

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Nạp rồng GLB trong hạn `timeoutMs`; lỗi hoặc quá hạn thì ghi log và trả `undefined` để world dùng rồng thủ tục.
 *
 * @remarks Mô hình về sau hạn bị bỏ.
 */
export async function loadDragonModelWithin(options: DragonLoadOptions): Promise<Object3D | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<"expired">((resolve) => {
    timer = setTimeout(() => resolve("expired"), options.timeoutMs);
  });
  try {
    const outcome = await Promise.race([options.load(), expired]);
    if (outcome !== "expired") return outcome;
    options.log(`[ui3d] nạp rồng mô hình quá ${options.timeoutMs} ms, dùng rồng thủ tục`);
    return undefined;
  } catch (error) {
    options.log(`[ui3d] không nạp được rồng mô hình, dùng rồng thủ tục: ${reasonOf(error)}`);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
