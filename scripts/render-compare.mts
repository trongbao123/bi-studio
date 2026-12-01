// So khung dựng của kernel Kaggle (kaggle/render/run.py --local) với đường ffmpeg CPU hiện tại (buildVideo) trên CÙNG ảnh + phụ đề.
// Chạy: FFMPEG=<ffmpeg có libass> FFPROBE=<ffprobe> BURN_TEXT=1 PYTHON=<python có torch+pillow> \
//   pnpm exec tsx scripts/render-compare.mts <thư mục có long-img-*.jpg> <file .ass lấy lời> <thư mục ra> [số ảnh=4] [giây mỗi ảnh=16]
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildVideo, FONT, LIFE_FRAMES, LIFE_SHOT_SECONDS, LOGO_CROP } from "../pipeline/render";
import { buildRenderManifest } from "../pipeline/render-kaggle";
import { buildTimeline, FPS, planLongShots } from "../pipeline/render-timeline";
import type { Cue } from "../pipeline/text";

const [imageDir, assFile, outDir, imageCount = "4", secondsPerImage = "16"] = process.argv.slice(2);
const images = Number(imageCount);
const seconds = images * Number(secondsPerImage);
const python = process.env.PYTHON ?? "python3";
const ffmpeg = process.env.FFMPEG ?? "ffmpeg";

/** Lời thoại (cue) từ file ASS — bỏ thẻ ghi đè {…}, giữ các câu bắt đầu trước `limit` giây. */
function cuesFromAss(file: string, limit: number): Cue[] {
  const time = (t: string) => t.split(":").reduce((n, p) => n * 60 + Number(p), 0);
  return readFileSync(file, "utf8").split("\n").filter((l) => l.startsWith("Dialogue:")).map((l) => {
    const f = l.split(",");
    return { start: time(f[1]), end: time(f[2]), text: f.slice(9).join(",").replace(/\{[^}]*\}/g, "").trim() };
  }).filter((c) => c.start < limit).map((c) => ({ ...c, end: Math.min(c.end, limit) }));
}

rmSync(outDir, { recursive: true, force: true });
const ref = path.join(outDir, "ref");
const mine = path.join(outDir, "mine");
mkdirSync(path.join(mine, "images"), { recursive: true });
mkdirSync(ref, { recursive: true });
for (let i = 0; i < images; i++) {
  copyFileSync(path.join(imageDir, `long-img-${i}.jpg`), path.join(ref, `long-img-${i}.jpg`));
  copyFileSync(path.join(imageDir, `long-img-${i}.jpg`), path.join(mine, "images", `img-${i}.jpg`));
}
const cues = cuesFromAss(assFile, seconds);
const scenes = Array.from({ length: images }, (_, i) => ({ start: i * Number(secondsPerImage), end: (i + 1) * Number(secondsPerImage) }));
const silent = path.join(ref, "silence.wav");
execFileSync(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", `anullsrc=r=24000:cl=mono`, "-t", String(seconds), silent]);

console.log(`● Tham chiếu: buildVideo (ffmpeg CPU) — ${images} ảnh, ${seconds}s, ${cues.length} câu`);
const t0 = Date.now();
await buildVideo({
  dir: ref, name: "long", narration: { audio: silent, cues, seconds }, prompts: scenes.map(() => ({ prompt: "x", action: false })) as never, scenes,
  w: 1920, h: 1080, imgW: 1280, imgH: 768, fontSize: 62, marginV: 70, noMusic: true, shotSeconds: LIFE_SHOT_SECONDS, frames: LIFE_FRAMES,
});
console.log(`  buildVideo ${((Date.now() - t0) / 1000).toFixed(0)}s`);

const plan = planLongShots({ scenes, actions: scenes.map(() => false), shotSeconds: LIFE_SHOT_SECONDS, frames: LIFE_FRAMES });
const manifest = buildRenderManifest({
  width: 1920, height: 1080, timeline: buildTimeline(plan, FPS), cues, burnText: process.env.BURN_TEXT !== "0",
  fontSize: 62, marginV: 70, logoCrop: LOGO_CROP ? 0.93 : 1, sharpen: true, vignette: true, seconds,
});
manifest.videoBitrate = 6_000_000;
writeFileSync(path.join(mine, "manifest.json"), JSON.stringify(manifest));
copyFileSync(FONT, path.join(mine, "font.ttf"));
copyFileSync("kaggle/render/subtitles.py", path.join(mine, "subtitles.py"));
execFileSync(ffmpeg, ["-v", "error", "-y", "-i", silent, "-c:a", "aac", path.join(mine, "mix.m4a")]);
console.log(`● Kernel --local (torch ${process.env.DEVICE ?? "cpu"}): ${manifest.timeline.totalFrames} khung`);
const t1 = Date.now();
const run = spawnSync(python, ["-I", "kaggle/render/run.py", "--local", mine, "--out", path.join(outDir, "mine.mp4"), "--device", process.env.DEVICE ?? "cpu"], { stdio: "inherit", env: process.env });
if (run.status !== 0) throw new Error(`run.py lỗi (${run.status})`);
console.log(`  kernel local ${((Date.now() - t1) / 1000).toFixed(0)}s`);
