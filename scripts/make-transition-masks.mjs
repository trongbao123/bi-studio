#!/usr/bin/env node
// Sinh texture mask cho chuyển cảnh mực/khói (pipeline/history-transitions.ts dùng làm mask của `maskedmerge`):
// ảnh grayscale 1920×1080, procedural bằng ffmpeg (noise + blur + curves), không vướng bản quyền ảnh ngoài.
// Chạy lại script này khi cần tái sinh ảnh; PNG ra được commit thẳng (texture tĩnh, không cần sinh lúc build).
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
const OUT_DIR = path.resolve("pipeline/assets/transitions");
const WIDTH = 1920;
const HEIGHT = 1080;

/** Vẽ một texture grayscale: nhiễu ngẫu nhiên → làm mờ theo `blurSigma` → nong tương phản theo đường cong. */
async function makeTexture(file, blurSigma, curve) {
  const out = path.join(OUT_DIR, file);
  const filter = `geq=random(1)*255:128:128,gblur=sigma=${blurSigma},curves=all='${curve}',format=gray`;
  await run(FFMPEG, ["-hide_banner", "-v", "error", "-y", "-f", "lavfi", "-i", `nullsrc=s=${WIDTH}x${HEIGHT}`, "-vf", filter, "-frames:v", "1", out]);
}

// Mực: vệt loang mềm, tương phản mạnh ở giữa dải xám (loang rõ từng đốm).
await makeTexture("ink.png", 42, "0/0 0.35/0.05 0.65/0.95 1/1");
// Khói: mờ rộng hơn, dải chuyển êm hơn mực (khói toả đều, không gắt cạnh).
await makeTexture("smoke.png", 90, "0/0.05 0.5/0.5 1/0.95");

console.log(`Đã sinh ink.png, smoke.png trong ${OUT_DIR}`);
