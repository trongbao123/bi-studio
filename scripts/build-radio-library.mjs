#!/usr/bin/env node
/** Run with Node 22+, FFmpeg and FFprobe: node --env-file=.env.local scripts/build-radio-library.mjs OUTPUT [SEARCH_CACHE] */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/** @remarks The Release pins these reviewed shots even when Pixabay changes its search ranking. */
const selections = [
  ["village", "vietnam village", [170834, 227740, 179321, 134998]],
  ["market", "vietnam market", [178430, 42089, 44927, 37453]],
  ["house", "courtyard", [32600, 32598, 20263, 140492]],
  ["rice", "rice paddy", [76626, 184811, 92372, 133242]],
  ["night", "vietnam night", [220452, 45699, 7667, 372360]],
  ["rain", "rain window", [11722, 168313, 42420, 17902]],
  ["hospital", "hospital hallway", [49809, 40353, 26732, 136458]],
  ["river", "vietnam river", [137018, 32414, 220296, 50567]],
  ["kitchen", "cooking kitchen", [267, 11610, 11606, 197205]],
  ["temple", "buddhist temple", [33078, 140664, 32065, 33642]],
];
const searchCacheTtlMs = 24 * 60 * 60 * 1000;

export async function searchPixabay({ cache, query, id }) {
  const name = id ? `id-${id}` : query;
  const file = path.join(cache, `${name}.json`);
  try {
    const age = Date.now() - (await stat(file)).mtimeMs;
    if (age < searchCacheTtlMs) {
      const cached = JSON.parse(await readFile(file, "utf8"));
      return cached.hits;
    }
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }

  const url = new URL("https://pixabay.com/api/videos/");
  const filters = id ? { id: String(id) } : {
    q: query, video_type: "film", safesearch: "true", min_width: "1920", min_height: "1080", per_page: "50",
  };
  url.search = new URLSearchParams({ ...filters, key: process.env.PIXABAY_API_KEY });
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(30000) });
  if (!response.ok) {
    throw new Error(`Pixabay search HTTP ${response.status}`);
  }

  const result = await response.json();
  if (!Array.isArray(result.hits)) {
    throw new Error("Invalid Pixabay response");
  }

  const partial = `${file}.${process.pid}.tmp`;
  await writeFile(partial, JSON.stringify(result));
  await rename(partial, file);

  return result.hits;
}

function probe(file) {
  const output = execFileSync(process.env.FFPROBE || "ffprobe", [
    "-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,duration,avg_frame_rate", "-of", "json", file,
  ]);
  const info = JSON.parse(output);

  return info.streams;
}

function validOutput(streams) {
  const [video] = streams;
  const normalized = streams.length === 1 && video.codec_name === "h264" && video.width === 1920 && video.height === 1080
    && video.avg_frame_rate === "24/1" && Number(video.duration) >= 15 && Number(video.duration) <= 30;

  return normalized;
}

async function digest(file) {
  const hash = createHash("sha256");
  for await (const buffer of createReadStream(file)) {
    hash.update(buffer);
  }

  const checksum = hash.digest("hex");

  return checksum;
}

function sourceUrl(hit) {
  const versions = Object.values(hit.videos).filter(v => v.width >= 1920 && v.height >= 1080 && v.width > v.height);
  const version = versions.sort((a, b) => a.width - b.width || a.size - b.size)[0];
  if (!version || !(hit.duration >= 15)) {
    throw new Error(`Ineligible source ${hit.id}`);
  }

  const url = new URL(version.url);
  const trustedCdn = url.origin === "https://cdn.pixabay.com" && !url.username && !url.password;
  if (!trustedCdn) {
    throw new Error("Invalid Pixabay CDN URL");
  }

  const page = new URL(hit.pageURL);
  const matchingPage = page.origin === "https://pixabay.com" && !page.username && !page.password && page.pathname.endsWith(`-${hit.id}/`);
  if (!matchingPage) {
    throw new Error(`Invalid Pixabay page for ${hit.id}`);
  }

  return url;
}

async function cachedClip({ receipt, file, hit, scene }) {
  try {
    const saved = JSON.parse(await readFile(receipt, "utf8"));
    const sameSource = saved.clip.id === hit.id && saved.clip.pageURL === hit.pageURL && saved.clip.scene === scene;
    if (sameSource && saved.sha256 === await digest(file)) {
      const streams = probe(file);
      const sameDuration = validOutput(streams) && Number(streams[0].duration) === saved.clip.seconds;
      if (sameDuration) {
        return saved.clip;
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }
}

function normalizeClip({ raw, staged, id }) {
  const source = probe(raw).find(stream => stream.codec_type === "video");
  const eligible = source && source.width >= 1920 && source.height >= 1080 && source.width > source.height && Number(source.duration) >= 15;
  if (!eligible) {
    throw new Error(`Downloaded media does not meet source requirements for ${id}`);
  }

  // A one-second dissolve into the head leaves the last frame adjacent to the new first frame.
  // Slow 15-second sources slightly to preserve at least 15 seconds after the overlap.
  const seconds = Math.min(25, Math.floor(Number(source.duration)));
  const scaled = "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1";
  const retimed = `trim=duration=${seconds},setpts=${seconds + 1}/${seconds}*(PTS-STARTPTS),fps=24,tpad=stop_mode=clone:stop_duration=1,trim=duration=${seconds + 1}`;
  const filter = [
    `[0:v]${retimed},${scaled},split[a][b]`,
    "[a]trim=start=1,setpts=PTS-STARTPTS[main]",
    "[b]trim=end=1,setpts=PTS-STARTPTS[head]",
    `[main][head]xfade=duration=1:offset=${seconds - 1},format=yuv420p[v]`,
  ].join(";");
  execFileSync(process.env.FFMPEG || "ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", raw, "-filter_complex", filter, "-map", "[v]",
    "-an", "-c:v", "libx264", "-threads", "3", "-preset", "veryfast", "-crf", "23", "-movflags", "+faststart", staged,
  ]);
  const streams = probe(staged);
  if (!validOutput(streams)) {
    throw new Error(`Invalid normalized output for ${id}`);
  }

  const duration = Number(streams[0].duration);

  return duration;
}

export async function prepareClip({ hit, scene, libraryDir, cache, scratch }) {
  const url = sourceUrl(hit);
  const file = path.join(libraryDir, `${hit.id}.mp4`);
  const receipt = path.join(cache, `normalized-v1-${hit.id}.json`);
  const cached = await cachedClip({ receipt, file, hit, scene });
  if (cached) {
    return cached;
  }

  const download = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(120000) });
  if (!download.ok || !download.body) {
    throw new Error(`Clip ${hit.id} HTTP ${download.status}`);
  }

  const raw = path.join(scratch, "source.mp4");
  await pipeline(Readable.fromWeb(download.body), createWriteStream(raw));
  const staged = path.join(scratch, `${hit.id}.mp4`);
  const seconds = normalizeClip({ raw, staged, id: hit.id });

  await rename(staged, file);
  const clip = { id: hit.id, pageURL: hit.pageURL, scene, seconds };
  const partial = `${receipt}.${process.pid}.tmp`;
  const sha256 = await digest(file);
  const record = JSON.stringify({ clip, sha256 });

  await writeFile(partial, record);
  await rename(partial, receipt);

  return clip;
}

async function buildLibrary() {
  if (!process.argv[2] || !process.env.PIXABAY_API_KEY) {
    throw new Error("Set PIXABAY_API_KEY and pass an output directory");
  }

  const libraryDir = path.resolve(process.argv[2]);
  const cache = path.resolve(process.argv[3] || `${libraryDir}-search-cache`);

  await mkdir(libraryDir, { recursive: true });
  await mkdir(cache, { recursive: true });
  const scratch = await mkdtemp(path.join(libraryDir, ".prepare-"));
  const clips = [];
  try {
    for (const [scene, query, ids] of selections) {
      const candidates = await searchPixabay({ cache, query });
      for (const id of ids) {
        console.log(`Preparing ${scene} · Pixabay ${id}`);
        const hit = candidates.find(video => video.id === id) || (await searchPixabay({ cache, id })).find(video => video.id === id);
        if (!hit) {
          throw new Error(`Pinned clip ${id} is unavailable`);
        }

        const clip = await prepareClip({ hit, scene, libraryDir, cache, scratch });
        clips.push(clip);
        console.log(`${clips.length}/40 ${scene} ${id} ${clip.seconds}s`);
      }
    }
    const manifest = path.join(scratch, "manifest.json");
    await writeFile(manifest, JSON.stringify({ clips }, null, 2) + "\n");
    await rename(manifest, path.join(libraryDir, "manifest.json"));
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  buildLibrary().catch(error => {
    const networkCode = error.cause?.code;
    const reason = networkCode ? `${error.message} (${networkCode})` : error.message;
    console.error(reason);
    process.exitCode = 1;
  });
}
