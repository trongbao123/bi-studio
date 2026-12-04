import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { SFX_TYPES, type SfxType } from "@/lib/crew/channel-style";
import type { EdlSfxEvent } from "@/lib/crew/edl";
import { EFFECT_SOURCE } from "./history-audio";
import { duration, ffmpeg, once } from "./ffmpeg";
import { gpuQuota } from "./kaggle";
import { queueSfxGeneration, runSfxQueue, sfxCacheFile, sfxCacheKey } from "./sfx-library";

const run = promisify(execFile);
const RELEASE_TAG = "sfx-library";
const SFX_COMMAND_TIMEOUT_MS = 30_000;
const GPU_WARNING_RATIO = 0.7;
const MS_PER_SECOND = 1000;
const OUTPUT_SAMPLE_RATE = 48_000;
const SFX_CATALOG: Record<SfxType, string> = {
  drum: "A single deep war drum strike with short natural decay. No music or speech.",
  shout: "Brief distant wordless crowd shout, muffled, with no music.",
  horn: "Short distant low signal horn blast with natural decay and no music.",
  fire: "A short burst of dry wood crackling, no music or speech.",
  water: "A single short splash of water, no music or speech.",
  wind: "Brief soft wind gust, no music or speech.",
  thunder: "One distant thunder rumble with short natural decay, no music or speech.",
  impact: "One low cinematic impact with short decay, no music or speech.",
  whoosh: "One short airy pass-by whoosh, no music or speech.",
  rain: "Brief gentle rain patter, no music or speech.",
};

function releaseRepo(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.AUDIOLDM_SFX !== "1" || !env.GITHUB_ACTIONS || !env.GH_TOKEN) return null;
  return env.GITHUB_REPOSITORY ?? null;
}

function assetName(type: SfxType): string {
  return `sfx-${type}-${sfxCacheKey(SFX_CATALOG[type])}.wav`;
}

async function releaseAssets(repo: string): Promise<Set<string>> {
  const { stdout } = await run("gh", ["release", "view", RELEASE_TAG, "--repo", repo, "--json", "assets", "--jq", ".assets[].name"], { timeout: SFX_COMMAND_TIMEOUT_MS });
  return new Set(stdout.trim().split("\n"));
}

async function validSfx(file: string): Promise<boolean> {
  return duration(file).then((seconds) => Number.isFinite(seconds) && seconds > 0, () => false);
}

/** Producer checks the release before reserving GPU. Each run can generate at most one batch of missing catalog entries. */
export async function warmSfxRelease(): Promise<void> {
  const repo = releaseRepo();
  if (!repo) return;
  const existing = await releaseAssets(repo).catch(() => null);
  const missing = SFX_TYPES.filter((type) => !existing?.has(assetName(type)));
  if (!missing.length) return;
  const quota = await gpuQuota();
  if (!quota || quota.usedSeconds / quota.totalSeconds > GPU_WARNING_RATIO) return;

  if (!existing) {
    await run("gh", ["release", "create", RELEASE_TAG, "--repo", repo, "--title", "Bi-Studio SFX library", "--notes", "Content-addressed AudioLDM2 sound effects.", "--latest=false"], { timeout: SFX_COMMAND_TIMEOUT_MS });
  }

  const dir = await mkdtemp(path.join(tmpdir(), "mts-sfx-"));
  try {
    for (const type of missing) await queueSfxGeneration(dir, type, SFX_CATALOG[type]);
    const outcome = await runSfxQueue(dir);
    for (const type of missing) {
      const generated = sfxCacheFile(dir, type, SFX_CATALOG[type]);
      if (!(await validSfx(generated))) continue;
      const asset = path.join(dir, assetName(type));
      await rename(generated, asset);
      await run("gh", ["release", "upload", RELEASE_TAG, asset, "--repo", repo], { timeout: SFX_COMMAND_TIMEOUT_MS });
    }
    if (outcome.reason) console.warn(`⚠ AudioLDM2: ${outcome.reason}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function downloadAsset(repo: string, dir: string, type: SfxType): Promise<string | null> {
  const name = assetName(type);
  const file = path.join(dir, name);
  if (await stat(file).then((entry) => entry.isFile() && entry.size > 0, () => false)) return file;
  const staging = await mkdtemp(path.join(dir, "download-"));
  try {
    await run("gh", ["release", "download", RELEASE_TAG, "--repo", repo, "--pattern", name, "--dir", staging], { timeout: SFX_COMMAND_TIMEOUT_MS });
    const downloaded = path.join(staging, name);
    if (!(await validSfx(downloaded))) return null;
    await rename(downloaded, file);
    return file;
  } catch {
    return null;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

type MixSfxTrack = { dir: string; events: readonly EdlSfxEvent[]; seconds: number; synthesizeMissing?: boolean };
type GeneratedSfx = { file?: string; event: EdlSfxEvent };
type SfxTrack = { file: string; covered: ReadonlySet<EdlSfxEvent> };

/** Mix available generated sounds only. The caller keeps its normal audio when the release or ffmpeg is unavailable. */
export async function generatedSfxTrack({ dir, events, seconds, synthesizeMissing = false }: MixSfxTrack): Promise<SfxTrack | null> {
  const repo = releaseRepo();
  if (!events.length || (!repo && !synthesizeMissing)) return null;
  try {
    const cacheDir = path.join(dir, "sfx-library");
    await mkdir(cacheDir, { recursive: true });
    const types = [...new Set(events.map((event) => event.type))];
    const assets = new Map(await Promise.all(types.map(async (type) => [type, repo ? await downloadAsset(repo, cacheDir, type) : null] as const)));
    const available: GeneratedSfx[] = [];
    for (const event of events) {
      const file = assets.get(event.type);
      if (file) available.push({ file, event });
      else if (synthesizeMissing) available.push({ event });
    }
    if (!available.length) return null;

    const key = createHash("sha256").update(JSON.stringify({ available, seconds })).digest("hex");
    const file = path.join(cacheDir, `mix-${key}.wav`);
    const inputs = available.flatMap(({ file, event }, index) => file ? ["-i", file] : ["-f", "lavfi", "-i", EFFECT_SOURCE[event.type](index)]);
    const filters = available.map(({ event }, index) =>
      `[${index}:a]atrim=duration=${event.duration},asetpts=PTS-STARTPTS,aformat=sample_rates=${OUTPUT_SAMPLE_RATE}:channel_layouts=stereo,adelay=${Math.round(event.at * MS_PER_SECOND)}:all=1,volume=${event.gain}[s${index}]`);
    const tracks = available.map((_, index) => `[s${index}]`).join("");
    const mix = `${tracks}amix=inputs=${available.length}:normalize=0[mix]`;
    await once(file, (output) => ffmpeg([...inputs, "-filter_complex", [...filters, mix].join(";"), "-map", "[mix]", "-t", String(seconds), output]));
    return { file, covered: new Set(available.map(({ event }) => event)) };
  } catch (error) {
    if (synthesizeMissing) throw error;
    console.warn(`⚠ AudioLDM2: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}
