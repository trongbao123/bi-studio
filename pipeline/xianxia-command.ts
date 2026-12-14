// Lệnh CLI cho phim tu tiên: mọi arg bắt đầu bằng `xianxia` (render.ts) đi qua đây: `xianxiashot:`, `xianxiaclip:`, `xianxiaposter[:<cõi>]`.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { dragonCreditLine } from "@/lib/scene3d/xianxia/credits";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import { TIEN_CANH_STATIONS } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";
import { parseXianxiaClipArg, parseXianxiaPosterArg, parseXianxiaShotArg, runXianxiaClip, runXianxiaPoster, runXianxiaShot } from "./xianxia-clip";

const DEFAULT_SHOT_DIR = ".devkit/shots";
const DEFAULT_POSTER_DIR = "public/realms";
const POSTER_PREFIX = "xianxiaposter";
const SUPPORTED_SYNTAX = "xianxiashot:<scene>[~<realm>]:<giây>[:WxH] | xianxiaclip:<realm>[~<realm>]:<giây>[:WxH] | xianxiaposter[:<cõi>]";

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

/** In dòng ghi công CC-BY của rồng và ghi cạnh mp4 (`<out>.credits.txt`) để dán vào mô tả video. */
async function publishClipCredits(out: string): Promise<void> {
  const line = dragonCreditLine();
  const file = `${out}.credits.txt`;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${line}\n`);
  console.log(`Ghi công (đặt vào mô tả video, đã ghi ${file}):`);
  console.log(line);
}

function runClipCommand(arg: string): Promise<unknown> {
  try {
    const config = parseXianxiaClipArg(arg);
    const out = process.env.XIANXIA_CLIP_OUT ?? `${DEFAULT_SHOT_DIR}/xianxia-${config.realm}-${config.seconds}s.mp4`;
    return runXianxiaClip(config, { out, gpu: process.env.XIANXIA_GPU === "1", station: parseShotStation(process.env.XIANXIA_STATION), log: console.log }).then(async (result) => {
      console.log(`Đã xuất ${out} (${result.frames} khung)`);
      await publishClipCredits(out);
      return result;
    });
  } catch (error) {
    return Promise.reject(error);
  }
}

function runPosterCommand(arg: string): Promise<unknown> {
  try {
    const realms = parseXianxiaPosterArg(arg);
    return generatePosters(realms);
  } catch (error) {
    return Promise.reject(error);
  }
}

function generatePosters(realms: readonly RealmId[]): Promise<unknown> {
  return runXianxiaPoster({ realms, outDir: process.env.XIANXIA_POSTER_DIR ?? DEFAULT_POSTER_DIR, gpu: process.env.XIANXIA_GPU === "1", log: console.log }).then((files) => {
    console.log(`Đã sinh ${files.join(", ")}`);
    return files;
  });
}

/** Chạy lệnh xianxia nếu `arg` là lệnh đã hỗ trợ; ngược lại trả `null`. */
export function xianxiaCommand(arg: string): Promise<unknown> | null {
  if (arg.startsWith("xianxiashot:")) return runShotCommand(arg);
  if (arg.startsWith("xianxiaclip:")) return runClipCommand(arg);
  if (arg === POSTER_PREFIX || arg.startsWith(`${POSTER_PREFIX}:`)) return runPosterCommand(arg);
  return null;
}

/** Điểm vào từ render.ts: lệnh chưa hỗ trợ thì reject để thoát khác 0, không im lặng. */
export function xianxiaRun(arg: string): Promise<unknown> {
  return xianxiaCommand(arg) ?? Promise.reject(new Error(`Lệnh xianxia chưa hỗ trợ: ${arg}. Có: ${SUPPORTED_SYNTAX}`));
}
