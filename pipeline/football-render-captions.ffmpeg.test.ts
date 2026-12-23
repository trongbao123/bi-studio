import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { scriptInput } from "../tests/fixtures/football-scene";
import type { FootballSpeak } from "./football-render-voice";

process.env.BURN_TEXT = "0";
const { ffmpeg } = await import("./ffmpeg");
const { renderFootballVideo } = await import("./football-render");

const tone: FootballSpeak = async ({ text, dir }) => {
  const audio = path.join(dir, "tone.wav");
  await ffmpeg(["-f", "lavfi", "-i", "sine=f=220:r=24000:d=3", "-af", "volume=2", audio]);

  return { audio, seconds: 3, cues: [{ start: 0, end: 3, text: text.slice(0, 40) }] };
};

describe("QC phụ đề", () => {
  it("BURN_TEXT=0 làm mất phụ đề thì video không được coi là xong", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "bong-da-"));

    await expect(renderFootballVideo({ input: scriptInput(), dir, speak: tone })).rejects.toThrow("Phụ đề");
  }, 120_000);
});
