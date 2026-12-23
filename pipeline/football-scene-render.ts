import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { FRAME_HEIGHT, FRAME_RATE, FRAME_WIDTH } from "@/lib/football/constants/scene.constant";
import { LAYOUT_VERSION, SCENE_THREADS, SUBTITLE_STYLE } from "@/lib/football/constants/scene-style.constant";
import { themeColors } from "@/lib/football/scene-colors";
import type { SceneCue } from "@/lib/football/scene-input";
import type { FootballScene } from "@/lib/football/scenes";
import { once } from "./ffmpeg";
import { runFootballFfmpeg } from "./football-ffmpeg";
import { rasterize, type Box, type SceneLayer } from "./football-scene-draw";
import { illustrationFilters } from "./football-scene-illustration";
import { motionFilters } from "./football-scene-motion";
import { backgroundSvg, PROGRESS_HEIGHT, progressSvg, sceneLayers, STRIPE_PERIOD, stripesSvg } from "./football-scene-svg";
import { assBurnFilter, BURN_TEXT } from "./render";
import { cuesForSegment, toAss } from "./text";

const STRIPE_SPEED = 80;
const FADE_SECONDS = 0.35;
const BLINK_SECONDS = 0.01;
const KEY_LENGTH = 20;
const HASH = { algorithm: "sha256", encoding: "hex" } as const;
const CRF = "22";
const FIRST_LAYER_INPUT = 3;
const LOOPED = `loop=loop=-1:size=1:start=0,setpts=N/(${FRAME_RATE}*TB)`;

/** Một cảnh cần dựng ra mp4. */
export interface SceneClipRequest {
  /** Cảnh. */
  scene: FootballScene;
  /** Phụ đề cả video. */
  cues: SceneCue[];
  /** Thư mục cất cảnh. */
  dir: string;
  /** Huỷ thì dừng cả ffmpeg. */
  signal?: AbortSignal;
}

/** Cảnh đã có file. */
export interface SceneClip {
  /** File mp4. */
  file: string;
  /** Lấy lại từ lượt trước. */
  reused: boolean;
}

interface Still {
  file: string;
  body: string;
  box: Box;
}

interface Graph {
  layers: SceneLayer[];
  seconds: number;
  subtitles: string;
  painted: boolean;
}

interface Encoding {
  request: SceneClipRequest;
  base: string;
  frames: number;
  out: string;
}

const frameBox = ({ width, height }: { width: number; height: number }): Box => ({ x: 0, y: 0, width, height });

async function writeStill({ file, body, box }: Still): Promise<void> {
  const png = await rasterize({ body, box });
  await writeFile(file, png);
}

function layerFilter({ layer, at }: { layer: SceneLayer; at: number }): string[] {
  const source = at + FIRST_LAYER_INPUT;
  const { x, y, rotate, enable } = motionFilters(layer);
  const brief = layer.until !== undefined && layer.until - layer.at < FADE_SECONDS;
  const duration = brief ? BLINK_SECONDS : FADE_SECONDS;
  const fade = `fade=t=in:st=${layer.at}:d=${duration}:alpha=1`;
  const prepared = `[${source}:v]format=rgba,${LOOPED},${fade}${rotate}[l${at}]`;
  const placed = `[v${at}][l${at}]overlay=x='${x}':y='${y}':eval=frame${enable}[v${at + 1}]`;

  return [prepared, placed];
}

function backdropFilters({ layers, seconds, painted }: Graph): string[] {
  const under = painted ? "under" : "v0";
  const moving = `[bg][st]overlay=x='-mod(t*${STRIPE_SPEED},${STRIPE_PERIOD})':y=0:eval=frame[${under}]`;
  if (!painted) {
    return [moving];
  }

  const input = FIRST_LAYER_INPUT + layers.length;
  const painting = illustrationFilters({ input, from: under, to: "v0", seconds });

  return [moving, ...painting];
}

function filterGraph(graph: Graph): string {
  const { layers, seconds, subtitles } = graph;
  const background = `[0:v]format=yuv420p,${LOOPED}[bg]`;
  const stripes = `[1:v]format=rgba,${LOOPED}[st]`;
  const runner = `[2:v]format=rgba,${LOOPED}[run]`;
  const backdrop = backdropFilters(graph);
  const stacked = layers.flatMap((layer, at) => layerFilter({ layer, at }));
  const progress = `[v${layers.length}][run]overlay=x='-w+w*t/${seconds}':y=0:eval=frame[vb]`;
  const burned = `[vb]format=yuv420p${subtitles}[out]`;

  return [background, stripes, runner, ...backdrop, ...stacked, progress, burned].join(";");
}

async function subtitleFilter({ scene, cues, base }: { scene: FootballScene; cues: SceneCue[]; base: string }): Promise<string> {
  const part = cuesForSegment(cues, scene.start, scene.end);
  if (!BURN_TEXT || part.length === 0) {
    return "";
  }

  const file = `${base}.ass`;
  const style = { width: FRAME_WIDTH, height: FRAME_HEIGHT, ...SUBTITLE_STYLE };
  const ass = toAss(part, style);
  await writeFile(file, ass);

  return assBurnFilter(file);
}

function sceneStills({ scene, layers, base }: { scene: FootballScene; layers: SceneLayer[]; base: string }): Still[] {
  const colors = themeColors(scene.theme);
  const { accent } = colors;
  const full = frameBox({ width: FRAME_WIDTH, height: FRAME_HEIGHT });
  const wide = frameBox({ width: FRAME_WIDTH + STRIPE_PERIOD, height: FRAME_HEIGHT });
  const strip = frameBox({ width: FRAME_WIDTH, height: PROGRESS_HEIGHT });
  const background = backgroundSvg(colors);
  const stripes = stripesSvg();
  const runner = progressSvg(accent);
  const content = layers.map((layer, at) => ({ file: `${base}-${at}.png`, body: layer.body, box: layer.box }));

  return [
    { file: `${base}-bg.png`, body: background, box: full },
    { file: `${base}-st.png`, body: stripes, box: wide },
    { file: `${base}-run.png`, body: runner, box: strip },
    ...content,
  ];
}

async function encodeScene({ request, base, frames, out }: Encoding): Promise<void> {
  const { scene, cues, signal } = request;
  const layers = sceneLayers(scene);
  const stills = sceneStills({ scene, layers, base });
  try {
    for (const still of stills) {
      signal?.throwIfAborted();
      await writeStill(still);
    }

    const subtitles = await subtitleFilter({ scene, cues, base });
    const seconds = frames / FRAME_RATE;
    const { illustration } = scene;
    const painted = illustration !== undefined;
    const graph = filterGraph({ layers, seconds, subtitles, painted });
    const files = [...stills.map((still) => still.file), ...(illustration ? [illustration] : [])];
    const sources = files.flatMap((file) => ["-i", file]);
    const encode = ["-c:v", "libx264", "-preset", "veryfast", "-crf", CRF, "-pix_fmt", "yuv420p", "-threads", String(SCENE_THREADS)];
    const output = ["-map", "[out]", "-frames:v", String(frames), "-r", String(FRAME_RATE), ...encode, out];
    const args = ["-v", "error", ...sources, "-filter_complex_threads", "1", "-filter_complex", graph, ...output];
    await runFootballFfmpeg({ args, signal });
  } finally {
    const removals = stills.map((still) => rm(still.file, { force: true }));
    await Promise.all(removals);
  }
}

async function pictureDigest(file: string | undefined): Promise<string> {
  if (!file) {
    return "";
  }

  const bytes = await readFile(file);

  return digestOf(bytes);
}

function digestOf(data: string | Buffer): string {
  return createHash(HASH.algorithm).update(data).digest(HASH.encoding);
}

/** Dựng một cảnh ra mp4; cảnh đã xong với cùng nội dung và phụ đề thì dùng lại. */
export async function renderSceneClip(request: SceneClipRequest): Promise<SceneClip> {
  const { scene, cues, dir, signal } = request;
  signal?.throwIfAborted();
  const firstFrame = Math.round(scene.start * FRAME_RATE);
  const frames = Math.round(scene.end * FRAME_RATE) - firstFrame;
  const spoken = cuesForSegment(cues, scene.start, scene.end);
  const content = { ...scene, start: 0, end: 0 };
  const drawing = sceneLayers(scene);
  const picture = await pictureDigest(scene.illustration);
  const identity = JSON.stringify({ LAYOUT_VERSION, SUBTITLE_STYLE, BURN_TEXT, frames, spoken, content, drawing, picture });
  const digest = digestOf(identity);
  const key = digest.slice(0, KEY_LENGTH);
  const base = path.join(dir, key);
  const file = `${base}.mp4`;

  await mkdir(dir, { recursive: true });
  const built = await once(file, (out) => encodeScene({ request, base, frames, out }));

  return { file, reused: !built };
}
