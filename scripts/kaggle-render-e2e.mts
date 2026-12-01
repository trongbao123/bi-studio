// Chạy thật 1 đoạn dựng trên Kaggle (P2): ảnh + lời có sẵn trong .render → renderOnKaggle → đo fps / phút GPU / cỡ file / lệch thời lượng.
// Chạy: pnpm exec tsx --env-file=<.env chỉ có KAGGLE_USERNAME/KAGGLE_API_TOKEN> scripts/kaggle-render-e2e.mts <thư mục .render có long-img-*.jpg, long.ass, narration.wav> <thư mục ra> [giây=160] [gpus=0]
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fetchKaggleGpuQuota } from "@/lib/kaggle-quota";
import { FONT, LIFE_FRAMES, LIFE_SHOT_SECONDS } from "../pipeline/render";
import { kaggleAuth, kernelOutput } from "../pipeline/kaggle";
import { buildRenderManifest, renderOnKaggle } from "../pipeline/render-kaggle";
import { buildTimeline, planLongShots } from "../pipeline/render-timeline";
import type { Cue } from "../pipeline/text";

const [srcDir, outDir, secondsArg = "160", gpusArg = "0"] = process.argv.slice(2);
const seconds = Number(secondsArg);
const SECONDS_PER_IMAGE = 20;
const images = Math.ceil(seconds / SECONDS_PER_IMAGE);

const time = (t: string) => t.split(":").reduce((n, p) => n * 60 + Number(p), 0);
const cues: Cue[] = readFileSync(path.join(srcDir, "long.ass"), "utf8").split("\n").filter((l) => l.startsWith("Dialogue:")).map((l) => {
  const f = l.split(",");
  return { start: time(f[1]), end: time(f[2]), text: f.slice(9).join(",").replace(/\{[^}]*\}/g, "").trim() };
}).filter((c) => c.start < seconds).map((c) => ({ ...c, end: Math.min(c.end, seconds) }));

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const imageFiles = new Map<number, string>();
for (let i = 0; i < images; i++) {
  const file = path.join(outDir, `img-${i}.jpg`);
  copyFileSync(path.join(srcDir, `long-img-${i % 19}.jpg`), file);
  imageFiles.set(i, file);
}
const scenes = Array.from({ length: images }, (_, i) => ({ start: i * SECONDS_PER_IMAGE, end: Math.min(seconds, (i + 1) * SECONDS_PER_IMAGE) }));
const audioFile = path.join(outDir, "mix.m4a");
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", path.join(srcDir, "narration.wav"), "-t", String(seconds), "-c:a", "aac", "-b:a", "160k", audioFile]);
const plan = planLongShots({ scenes, actions: scenes.map(() => false), shotSeconds: LIFE_SHOT_SECONDS, frames: LIFE_FRAMES });
const manifest = { ...buildRenderManifest({
  width: 1920, height: 1080, timeline: buildTimeline(plan), cues, burnText: true, fontSize: 62, marginV: 70, logoCrop: 0.93, sharpen: true, vignette: true, seconds,
}), gpus: Number(gpusArg) };

const quotaBefore = await fetchKaggleGpuQuota();
const started = Date.now();
const out = path.join(outDir, "long.mp4");
const outcome = await renderOnKaggle({ dir: outDir, out, manifest, imageFiles, audioFile, fontFile: FONT, seconds, log: (t) => console.log(`  ${t}`) });
const wall = (Date.now() - started) / 60_000;
console.log("Kết quả:", JSON.stringify(outcome), `· ${manifest.timeline.totalFrames} khung · tổng ${wall.toFixed(1)} phút`);
const auth = kaggleAuth()!;
const session = JSON.parse(readFileSync(path.join(outDir, "kaggle-render.json"), "utf8")) as { kernelSlug: string };
const files = await kernelOutput(auth, session.kernelSlug);
for (const line of files.log.split("\n").filter((l) => l.includes("MTS_RENDER"))) console.log(" ", line.slice(0, 400));
const quotaAfter = await fetchKaggleGpuQuota();
if (quotaBefore && quotaAfter) console.log(`Quota GPU: +${((quotaAfter.usedSeconds - quotaBefore.usedSeconds) / 60).toFixed(1)} phút (${Math.round(quotaAfter.usedSeconds / 60)}/${Math.round(quotaAfter.totalSeconds / 60)})`);
