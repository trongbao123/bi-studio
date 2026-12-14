import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { Edl } from "@/lib/crew/edl";
import { CrewPromptKey } from "@/lib/prompts/enums/CrewPromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { duration } from "../ffmpeg";
import { prepareClipImage } from "../i2v";
import { buildManifest, motionPrompt } from "../i2v-plan";
import { gpuQuota, kaggleAuth, runI2v } from "../kaggle";
import type { CrewFrame } from "./colorist";

type VideoArtistInput = { edl: Edl; limit: number; frames: CrewFrame[]; videoId: number; dir: string };
type ArtistClip = { shotId: string; source: string; cached: string };

const SECONDS_PER_MINUTE = 60;
const ARTIST_TIMEOUT_MINUTES = 20;
const ESTIMATED_SECONDS_PER_CLIP = 90;
const ESTIMATED_STARTUP_SECONDS = 300;
const MAX_BATCH_CLIPS = Math.floor((ARTIST_TIMEOUT_MINUTES * SECONDS_PER_MINUTE - ESTIMATED_STARTUP_SECONDS) / ESTIMATED_SECONDS_PER_CLIP);
const REQUIRED_CLIP_SECONDS = 2;
const ARTIST_CLIP_SEED = 42;

/** Prompt chuyển động nền nhẹ cho clip; đọc từ kho prompt mỗi lần dùng vì kho nạp sau khi module được import. */
export function ambientMotion(): string {
  const motion = promptText(CrewPromptKey.AmbientMotion);
  const prompt = motionPrompt(motion);

  return prompt;
}

async function validClip(file: string): Promise<boolean> {
  if (!(await stat(file).then((entry) => entry.isFile() && entry.size > 0, () => false))) return false;
  return duration(file).then((seconds) => Number.isFinite(seconds) && seconds >= REQUIRED_CLIP_SECONDS, () => false);
}

async function prepareArtistClips(frames: CrewFrame[], stage: string, cacheDir: string): Promise<ArtistClip[]> {
  const manifest = buildManifest([{ id: 0, image: "still.jpg", prompt: ambientMotion(), seed: ARTIST_CLIP_SEED }]);
  const kernel = await readFile(path.join(process.cwd(), "kaggle/i2v/run.py"));
  const config = createHash("sha256").update(JSON.stringify(manifest)).update(kernel);
  const prepared: ArtistClip[] = [];
  for (const [index, { shotId, jpg }] of frames.entries()) {
    const source = path.join(stage, `still-${index}.jpg`);
    const ready = await prepareClipImage(jpg, source).then(() => true, () => false);
    if (!ready) continue;
    const digest = config.copy().update(await readFile(source)).digest("hex");
    prepared.push({ shotId, source, cached: path.join(cacheDir, `${digest}.mp4`) });
  }
  return prepared;
}

type RenderArtistBatch = { videoId: number; stage: string; missing: ArtistClip[]; clips: Map<string, string> };

async function renderArtistBatch({ videoId, stage, missing, clips }: RenderArtistBatch, render: typeof runI2v): Promise<void> {
  const quota = await gpuQuota().catch(() => null);
  if (!quota || !Number.isFinite(quota.totalSeconds) || !Number.isFinite(quota.usedSeconds) || quota.usedSeconds < 0) return;
  const maxAffordableClips = Math.floor((quota.totalSeconds - quota.usedSeconds - ESTIMATED_STARTUP_SECONDS) / ESTIMATED_SECONDS_PER_CLIP);
  const count = Math.min(maxAffordableClips, MAX_BATCH_CLIPS);
  if (count < 1) return;

  const selectedByCache = new Map<string, ArtistClip>();
  for (const clip of missing) if (!selectedByCache.has(clip.cached)) selectedByCache.set(clip.cached, clip);
  const selected = [...selectedByCache.values()].slice(0, count);
  const motion = ambientMotion();
  const jobs = selected.map(({ source }, id) => ({ id, image: path.basename(source), prompt: motion, seed: ARTIST_CLIP_SEED, file: source }));
  const kaggleRun = await render({ videoId, dir: stage, jobs, timeoutMinutes: ARTIST_TIMEOUT_MINUTES, disposableKernel: true });
  const cached = new Set<string>();
  for (const [id, file] of kaggleRun.clips) {
    const clip = selected[id];
    if (!clip || !(await validClip(file))) continue;
    const staged = path.join(stage, `cached-${id}.mp4`);
    await copyFile(file, staged);
    await rename(staged, clip.cached);
    cached.add(clip.cached);
  }
  for (const clip of missing) if (cached.has(clip.cached)) clips.set(clip.shotId, clip.cached);
}

/** Reuse only clips keyed to the prepared still and model settings. Unknown quota disables new GPU work. */
export async function runVideoArtist({ edl, limit, frames, videoId, dir }: VideoArtistInput, render = runI2v): Promise<Map<string, string>> {
  const clips = new Map<string, string>();
  if (!Number.isSafeInteger(limit) || limit <= 0) return clips;
  const frameByShotId = new Map(frames.map((frame) => [frame.shotId, frame]));
  const selected = edl.shots
    .filter((shot) => shot.emphasis.includes("hero_clip") && frameByShotId.has(shot.shotId))
    .slice(0, limit)
    .map((shot) => frameByShotId.get(shot.shotId)!);
  if (!selected.length) return clips;

  const cacheDir = path.join(dir, "video-artist");
  await mkdir(cacheDir, { recursive: true });
  const stage = await mkdtemp(path.join(cacheDir, "batch-"));
  try {
    const prepared = await prepareArtistClips(selected, stage, cacheDir);
    const missing: ArtistClip[] = [];
    for (const clip of prepared) {
      if (await validClip(clip.cached)) clips.set(clip.shotId, clip.cached);
      else missing.push(clip);
    }
    if (missing.length && kaggleAuth()) await renderArtistBatch({ videoId, stage, missing, clips }, render);
    return clips;
  } finally {
    await rm(stage, { recursive: true, force: true }).catch(() => undefined);
  }
}
