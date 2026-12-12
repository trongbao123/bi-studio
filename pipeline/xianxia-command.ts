// Lệnh CLI cho phim tu tiên: mọi arg bắt đầu bằng `xianxia` (render.ts) đi qua đây. Pha này chỉ có `xianxiashot:`.
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import { TIEN_CANH_STATIONS } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";
import { parseXianxiaShotArg, runXianxiaShot } from "./xianxia-clip";

const DEFAULT_SHOT_DIR = ".devkit/shots";
const SUPPORTED_SYNTAX = "xianxiashot:<scene>:<giây>[:WxH]";

/** Đọc `XIANXIA_STATION`: bỏ trống → `undefined`; không phải một `RealmId` có trạm thì ném lỗi kèm danh sách hợp lệ (trước khi mở Chrome). */
export function parseShotStation(value: string | undefined): RealmId | undefined {
  if (value === undefined || value === "") return undefined;
  const stations = Object.keys(TIEN_CANH_STATIONS);
  if (!stations.includes(value)) throw new Error(`XIANXIA_STATION "${value}" không hợp lệ. Có: ${stations.join(", ")}`);
  return value as RealmId;
}

function runShotCommand(arg: string): Promise<unknown> {
  try {
    const config = parseXianxiaShotArg(arg);
    return runXianxiaShot(config, { outDir: process.env.XIANXIA_SHOT_DIR ?? DEFAULT_SHOT_DIR, gpu: process.env.XIANXIA_GPU === "1", station: parseShotStation(process.env.XIANXIA_STATION), log: console.log }).then((result) => {
      console.log(`Đã chụp ${result.file}`);
      return result;
    });
  } catch (error) {
    return Promise.reject(error);
  }
}

/** Chạy lệnh xianxia nếu `arg` là lệnh đã hỗ trợ; ngược lại trả `null`. */
export function xianxiaCommand(arg: string): Promise<unknown> | null {
  if (arg.startsWith("xianxiashot:")) return runShotCommand(arg);
  return null;
}

/** Điểm vào từ render.ts: lệnh chưa hỗ trợ thì reject để thoát khác 0, không im lặng. */
export function xianxiaRun(arg: string): Promise<unknown> {
  return xianxiaCommand(arg) ?? Promise.reject(new Error(`Lệnh xianxia chưa hỗ trợ: ${arg}. Có: ${SUPPORTED_SYNTAX}`));
}
