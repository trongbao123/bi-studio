import { execFile } from "node:child_process";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseArgs, promisify } from "node:util";
import { FOOTBALL_CUE_CHARS } from "@/lib/football/constants/scene-style.constant";
import { duration } from "./ffmpeg";
import { runFootballFfmpeg } from "./football-ffmpeg";
import { renderFootballVideo } from "./football-render";
import { parseRenderInput } from "./football-render-input";
import type { FootballSpeak } from "./football-render-voice";
import { cuesForChunk, sentences } from "./text";

const BYTES_PER_MEGABYTE = 1_048_576;
const TRIAL_VOICE = "Linh";

const sayVoice: FootballSpeak = async ({ text, dir, signal }) => {
  const spoken = path.join(dir, "say.aiff");
  const audio = path.join(dir, "say.wav");

  await promisify(execFile)("say", ["-v", TRIAL_VOICE, "-o", spoken, text], { signal });
  await runFootballFfmpeg({ args: ["-v", "error", "-i", spoken, "-ar", "24000", "-ac", "1", audio], signal });
  const seconds = await duration(audio);
  const cues = cuesForChunk(sentences(text), 0, seconds, FOOTBALL_CUE_CHARS);

  return { audio, seconds, cues };
};

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { dir: { type: "string" }, "giong-thu": { type: "boolean" } } });
  const [source] = positionals;
  if (!source) {
    throw new Error("Thiếu đường dẫn file JSON kịch bản.");
  }

  const raw = await readFile(source, "utf8");
  const input = parseRenderInput(raw);
  const prefix = path.join(os.tmpdir(), "bong-da-");
  const dir = values.dir ?? (await mkdtemp(prefix));
  const controller = new AbortController();
  const stop = () => controller.abort(new Error("Dừng theo yêu cầu."));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  const speak = values["giong-thu"] ? sayVoice : undefined;

  console.log(`Thư mục làm việc: ${dir}`);
  const video = await renderFootballVideo({ input, dir, speak, signal: controller.signal });
  const { size } = await stat(video.file);
  const megabytes = (size / BYTES_PER_MEGABYTE).toFixed(1);
  console.log(`Video: ${video.file} (${video.seconds.toFixed(1)} giây, ${megabytes} MB)`);
  console.log(`Thumbnail: ${video.thumbnail}`);
  console.log(`Cảnh: ${video.scenes.length}, dùng lại ${video.reusedScenes}`);
  console.log(`Giây từng khâu: ${JSON.stringify(video.timings)}`);
  console.log(video.credits);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
